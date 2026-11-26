import crypto from 'node:crypto';
import { Room } from '../models/Room.js';
import { DeviceSession } from '../models/DeviceSession.js';
import { hashPasscode, timingSafeHashMatch } from '../utils/cryptoUtils.js';
import { sanitizeDeviceName } from '../utils/sanitize.js';
import { roomIdRegex } from '../utils/validators.js';

/**
 * In-memory active signaling registry (room metadata + peer routing).
 * Never stores or relays file payloads.
 */
const activeRooms = new Map();
const socketIndex = new Map(); // socket.id -> { roomId, peerId }

function getOrCreateRoomState(roomId) {
  if (!activeRooms.has(roomId)) {
    activeRooms.set(roomId, {
      roomId,
      ownerPeerId: null,
      ownerSocketId: null,
      approvedPeers: new Map(), // peerId -> { peerId, socketId, deviceName, role, joinedAt }
      pendingRequests: new Map(), // requestId -> { requestId, peerId, socketId, deviceName, requestedAt }
      kickedPeers: new Set(),
    });
  }
  return activeRooms.get(roomId);
}

export function getActiveRoomCount() {
  let count = 0;
  for (const state of activeRooms.values()) {
    if (state.approvedPeers.size > 0) count += 1;
  }
  return count;
}

function serializeRoomForClient(room) {
  return {
    roomId: room.roomId,
    roomName: room.roomName,
    ownerDeviceName: room.ownerDeviceName,
    ownerPeerId: room.ownerPeerId,
    maxParticipants: room.maxParticipants,
    requireApproval: room.requireApproval,
    hasPasscode: room.hasPasscode,
    maxFileSizeMB: room.maxFileSizeMB,
    allowBroadcast: room.allowBroadcast,
    status: room.isExpired() ? 'expired' : room.status,
    expiresAt: room.expiresAt,
  };
}

function createSocketRateLimiter(maxEvents = 180, windowMs = 10000) {
  const hits = new Map();
  return (socketId) => {
    const now = Date.now();
    const record = hits.get(socketId) || { count: 0, resetAt: now + windowMs };
    if (now > record.resetAt) {
      record.count = 0;
      record.resetAt = now + windowMs;
    }
    record.count += 1;
    hits.set(socketId, record);
    return record.count <= maxEvents;
  };
}

async function syncRoomParticipantCount(roomId, count) {
  try {
    await Room.updateOne({ roomId }, { $set: { activeParticipantCount: count } });
  } catch (err) {
    console.error('[Signaling] Failed syncing participant count:', err.message);
  }
}

export function registerSignalingHandlers(io) {
  const allowSocketEvent = createSocketRateLimiter(200, 10000);

  // Periodic expiration check for active rooms
  const expiryTimer = setInterval(async () => {
    try {
      const now = new Date();
      for (const [roomId, state] of activeRooms.entries()) {
        const room = await Room.findOne({ roomId }).select('status expiresAt');
        if (!room || room.status !== 'active' || now > room.expiresAt) {
          if (room && room.status === 'active' && now > room.expiresAt) {
            room.status = 'expired';
            room.activeParticipantCount = 0;
            await room.save();
          }
          io.to(`room:${roomId}`).emit('room:closed', {
            roomId,
            reason: 'Room has expired.',
          });
          for (const peer of state.approvedPeers.values()) {
            socketIndex.delete(peer.socketId);
          }
          for (const req of state.pendingRequests.values()) {
            socketIndex.delete(req.socketId);
          }
          activeRooms.delete(roomId);
        }
      }
    } catch (err) {
      console.error('[Signaling] Expiry sweep error:', err.message);
    }
  }, 30000);
  expiryTimer.unref();

  io.on('connection', (socket) => {
    const checkRate = (eventName) => {
      if (!allowSocketEvent(socket.id)) {
        socket.emit('room:error', {
          code: 'RATE_LIMITED',
          message: `Signaling rate limit exceeded on ${eventName}.`,
        });
        return false;
      }
      return true;
    };

    const detachPreviousRoom = async () => {
      const existing = socketIndex.get(socket.id);
      if (!existing) return;
      const { roomId, peerId } = existing;
      socketIndex.delete(socket.id);

      const state = activeRooms.get(roomId);
      if (!state) return;

      // Remove pending request if socket disconnected while awaiting approval
      for (const [reqId, pending] of state.pendingRequests.entries()) {
        if (pending.socketId === socket.id || pending.peerId === peerId) {
          state.pendingRequests.delete(reqId);
          if (state.ownerSocketId) {
            io.to(state.ownerSocketId).emit('room:approval-cancelled', {
              roomId,
              requestId: reqId,
              peerId: pending.peerId,
            });
          }
        }
      }

      const peer = state.approvedPeers.get(peerId);
      if (peer && peer.socketId === socket.id) {
        state.approvedPeers.delete(peerId);
        if (state.ownerSocketId === socket.id) {
          state.ownerSocketId = null;
        }
        socket.leave(`room:${roomId}`);
        io.to(`room:${roomId}`).emit('room:peer-left', {
          roomId,
          peerId,
          deviceName: peer.deviceName,
        });
        await DeviceSession.updateOne(
          { roomId, peerId },
          { $set: { isOnline: false, disconnectedAt: new Date(), socketId: null } }
        ).catch(() => {});
        await syncRoomParticipantCount(roomId, state.approvedPeers.size);
      }

      if (state.approvedPeers.size === 0 && state.pendingRequests.size === 0) {
        activeRooms.delete(roomId);
      }
    };

    const admitPeer = async ({ room, state, targetSocket, peerId, deviceName, role }) => {
      const otherPeers = [];
      for (const p of state.approvedPeers.values()) {
        if (p.peerId !== peerId) {
          otherPeers.push({
            peerId: p.peerId,
            deviceName: p.deviceName,
            role: p.role,
            joinedAt: p.joinedAt,
          });
        }
      }

      const peerRecord = {
        peerId,
        socketId: targetSocket.id,
        deviceName,
        role,
        joinedAt: new Date().toISOString(),
      };

      state.approvedPeers.set(peerId, peerRecord);
      socketIndex.set(targetSocket.id, { roomId: room.roomId, peerId });
      targetSocket.join(`room:${room.roomId}`);

      await DeviceSession.findOneAndUpdate(
        { roomId: room.roomId, peerId },
        {
          $set: {
            socketId: targetSocket.id,
            deviceName,
            role,
            approvalStatus: 'approved',
            isOnline: true,
            connectedAt: new Date(),
            disconnectedAt: null,
          },
        },
        { upsert: true, new: true }
      );
      await syncRoomParticipantCount(room.roomId, state.approvedPeers.size);

      targetSocket.emit('room:joined', {
        roomId: room.roomId,
        role,
        selfPeerId: peerId,
        deviceName,
        room: serializeRoomForClient(room),
        peers: otherPeers,
        pendingRequests:
          role === 'owner' ? Array.from(state.pendingRequests.values()) : [],
      });

      targetSocket.to(`room:${room.roomId}`).emit('room:peer-joined', {
        roomId: room.roomId,
        peer: {
          peerId: peerRecord.peerId,
          deviceName: peerRecord.deviceName,
          role: peerRecord.role,
          joinedAt: peerRecord.joinedAt,
        },
      });
    };

    socket.on('room:host-join', async (payload = {}) => {
      if (!checkRate('room:host-join')) return;
      try {
        const roomId = String(payload.roomId || '').toUpperCase().trim();
        const ownerSecret = String(payload.ownerSecret || '');
        const peerId = String(payload.peerId || '').trim();
        const deviceName = sanitizeDeviceName(payload.deviceName, 'Room Host');

        if (!roomIdRegex.test(roomId) || !ownerSecret || peerId.length < 6) {
          return socket.emit('room:error', {
            code: 'INVALID_PARAMS',
            message: 'Missing or invalid host room credentials.',
          });
        }

        const room = await Room.findOne({ roomId }).select('+ownerSecretHash');
        if (!room) {
          return socket.emit('room:error', { code: 'NOT_FOUND', message: 'Room not found.' });
        }
        if (room.isExpired() || room.status !== 'active') {
          return socket.emit('room:error', {
            code: 'ROOM_CLOSED',
            message: 'Room is expired or closed.',
          });
        }
        if (!timingSafeHashMatch(ownerSecret, room.ownerSecretHash)) {
          return socket.emit('room:error', {
            code: 'UNAUTHORIZED',
            message: 'Invalid room owner credentials.',
          });
        }

        await detachPreviousRoom();

        const state = getOrCreateRoomState(roomId);
        state.ownerPeerId = peerId;
        state.ownerSocketId = socket.id;

        await admitPeer({
          room,
          state,
          targetSocket: socket,
          peerId,
          deviceName,
          role: 'owner',
        });
      } catch (err) {
        console.error('[Signaling] room:host-join error:', err);
        socket.emit('room:error', {
          code: 'SERVER_ERROR',
          message: 'Failed to join room as host.',
        });
      }
    });

    socket.on('room:request-join', async (payload = {}) => {
      if (!checkRate('room:request-join')) return;
      try {
        const roomId = String(payload.roomId || '').toUpperCase().trim();
        const roomToken = String(payload.roomToken || '');
        const passcode = payload.passcode ? String(payload.passcode).trim() : '';
        const peerId = String(payload.peerId || '').trim();
        const deviceName = sanitizeDeviceName(payload.deviceName, 'Guest Peer');

        if (!roomIdRegex.test(roomId) || !roomToken || peerId.length < 6) {
          return socket.emit('room:error', {
            code: 'INVALID_PARAMS',
            message: 'Invalid room ID, token, or peer identifier.',
          });
        }

        const room = await Room.findOne({ roomId }).select('+tokenHash +passcodeHash');
        if (!room) {
          return socket.emit('room:error', { code: 'NOT_FOUND', message: 'Room not found.' });
        }
        if (room.isExpired()) {
          if (room.status === 'active') {
            room.status = 'expired';
            await room.save();
          }
          return socket.emit('room:error', {
            code: 'ROOM_EXPIRED',
            message: 'This room has expired.',
          });
        }
        if (room.status !== 'active') {
          return socket.emit('room:error', {
            code: 'ROOM_CLOSED',
            message: 'This room has been closed by the owner.',
          });
        }
        if (!timingSafeHashMatch(roomToken, room.tokenHash)) {
          return socket.emit('room:error', {
            code: 'UNAUTHORIZED',
            message: 'Unauthorized: invalid room security token.',
          });
        }
        if (room.hasPasscode) {
          const expected = room.passcodeHash;
          const actual = passcode ? hashPasscode(passcode, roomId) : '';
          if (!actual || actual !== expected) {
            return socket.emit('room:error', {
              code: 'INVALID_PASSCODE',
              message: 'Incorrect room passcode.',
            });
          }
        }

        const state = getOrCreateRoomState(roomId);
        if (state.kickedPeers.has(peerId)) {
          return socket.emit('room:error', {
            code: 'KICKED',
            message: 'You were removed from this room by the host.',
          });
        }

        // Check if this peerId was already approved previously in this room (e.g. reconnect for transfer resume)
        const existingSession = await DeviceSession.findOne({ roomId, peerId });
        const wasPreviouslyApproved = existingSession?.approvalStatus === 'approved';

        if (!wasPreviouslyApproved && state.approvedPeers.size >= room.maxParticipants) {
          return socket.emit('room:error', {
            code: 'ROOM_FULL',
            message: `Room capacity reached (${room.maxParticipants} max devices).`,
          });
        }

        await detachPreviousRoom();

        if (!room.requireApproval || wasPreviouslyApproved) {
          await admitPeer({
            room,
            state,
            targetSocket: socket,
            peerId,
            deviceName,
            role: 'participant',
          });
          return;
        }

        const requestId = crypto.randomUUID();
        const requestObj = {
          requestId,
          peerId,
          socketId: socket.id,
          deviceName,
          requestedAt: new Date().toISOString(),
        };

        // Replace any stale pending request from the same peerId
        for (const [existingReqId, pending] of state.pendingRequests.entries()) {
          if (pending.peerId === peerId) {
            state.pendingRequests.delete(existingReqId);
          }
        }

        state.pendingRequests.set(requestId, requestObj);
        socketIndex.set(socket.id, { roomId, peerId });

        await DeviceSession.findOneAndUpdate(
          { roomId, peerId },
          {
            $set: {
              socketId: socket.id,
              deviceName,
              role: 'participant',
              approvalStatus: 'pending',
              isOnline: false,
            },
          },
          { upsert: true }
        );

        socket.emit('room:waiting-approval', {
          roomId,
          requestId,
          roomName: room.roomName,
          hostOnline: Boolean(state.ownerSocketId),
        });

        if (state.ownerSocketId) {
          io.to(state.ownerSocketId).emit('room:approval-required', {
            roomId,
            request: requestObj,
          });
        }
      } catch (err) {
        console.error('[Signaling] room:request-join error:', err);
        socket.emit('room:error', {
          code: 'SERVER_ERROR',
          message: 'Unable to process join request.',
        });
      }
    });

    socket.on('room:approval-decision', async (payload = {}) => {
      if (!checkRate('room:approval-decision')) return;
      try {
        const roomId = String(payload.roomId || '').toUpperCase().trim();
        const requestId = String(payload.requestId || '').trim();
        const approved = Boolean(payload.approved);

        const state = activeRooms.get(roomId);
        if (!state || state.ownerSocketId !== socket.id) {
          return socket.emit('room:error', {
            code: 'UNAUTHORIZED',
            message: 'Only the active room host can approve or reject participants.',
          });
        }

        const pending = state.pendingRequests.get(requestId);
        if (!pending) return;

        state.pendingRequests.delete(requestId);
        const requesterSocket = io.sockets.sockets.get(pending.socketId);

        if (!approved) {
          await DeviceSession.updateOne(
            { roomId, peerId: pending.peerId },
            { $set: { approvalStatus: 'rejected', isOnline: false } }
          ).catch(() => {});

          if (requesterSocket) {
            socketIndex.delete(requesterSocket.id);
            requesterSocket.emit('room:join-rejected', {
              roomId,
              reason: 'The room host declined your request to join.',
            });
          }
          return;
        }

        const room = await Room.findOne({ roomId });
        if (!room || room.isExpired() || room.status !== 'active') {
          if (requesterSocket) {
            requesterSocket.emit('room:error', {
              code: 'ROOM_CLOSED',
              message: 'Room expired or closed.',
            });
          }
          return;
        }

        if (state.approvedPeers.size >= room.maxParticipants) {
          if (requesterSocket) {
            requesterSocket.emit('room:error', {
              code: 'ROOM_FULL',
              message: `Room capacity reached (${room.maxParticipants} max devices).`,
            });
          }
          return;
        }

        if (!requesterSocket) {
          return;
        }

        await admitPeer({
          room,
          state,
          targetSocket: requesterSocket,
          peerId: pending.peerId,
          deviceName: pending.deviceName,
          role: 'participant',
        });
      } catch (err) {
        console.error('[Signaling] room:approval-decision error:', err);
      }
    });

    const relaySignaling = (eventName, payload, validator) => {
      if (!checkRate(eventName)) return;
      const membership = socketIndex.get(socket.id);
      if (!membership) return;

      const roomId = String(payload?.roomId || '').toUpperCase().trim();
      const targetPeerId = String(payload?.targetPeerId || '').trim();
      if (!roomId || roomId !== membership.roomId || !targetPeerId) return;

      const state = activeRooms.get(roomId);
      if (!state) return;

      const senderPeer = state.approvedPeers.get(membership.peerId);
      const targetPeer = state.approvedPeers.get(targetPeerId);
      if (!senderPeer || senderPeer.socketId !== socket.id || !targetPeer) {
        return;
      }

      if (!validator(payload)) return;

      io.to(targetPeer.socketId).emit(eventName, {
        roomId,
        fromPeerId: membership.peerId,
        ...(eventName === 'webrtc:ice-candidate'
          ? { candidate: payload.candidate }
          : { sdp: payload.sdp }),
      });
    };

    socket.on('webrtc:offer', (payload) => {
      relaySignaling(
        'webrtc:offer',
        payload,
        (p) => p?.sdp && p.sdp.type === 'offer' && typeof p.sdp.sdp === 'string'
      );
    });

    socket.on('webrtc:answer', (payload) => {
      relaySignaling(
        'webrtc:answer',
        payload,
        (p) => p?.sdp && p.sdp.type === 'answer' && typeof p.sdp.sdp === 'string'
      );
    });

    socket.on('webrtc:ice-candidate', (payload) => {
      relaySignaling(
        'webrtc:ice-candidate',
        payload,
        (p) => p?.candidate && typeof p.candidate.candidate === 'string'
      );
    });

    socket.on('room:kick-peer', async (payload = {}) => {
      if (!checkRate('room:kick-peer')) return;
      const roomId = String(payload.roomId || '').toUpperCase().trim();
      const targetPeerId = String(payload.targetPeerId || '').trim();
      const state = activeRooms.get(roomId);

      if (!state || state.ownerSocketId !== socket.id) {
        return socket.emit('room:error', {
          code: 'UNAUTHORIZED',
          message: 'Only the room owner can remove participants.',
        });
      }
      if (!targetPeerId || targetPeerId === state.ownerPeerId) return;

      const target = state.approvedPeers.get(targetPeerId);
      if (!target) return;

      state.kickedPeers.add(targetPeerId);
      state.approvedPeers.delete(targetPeerId);
      socketIndex.delete(target.socketId);

      const targetSocket = io.sockets.sockets.get(target.socketId);
      if (targetSocket) {
        targetSocket.leave(`room:${roomId}`);
        targetSocket.emit('room:kicked', {
          roomId,
          reason: 'Removed from the room by the host.',
        });
      }

      io.to(`room:${roomId}`).emit('room:peer-left', {
        roomId,
        peerId: targetPeerId,
        deviceName: target.deviceName,
        kicked: true,
      });

      await DeviceSession.updateOne(
        { roomId, peerId: targetPeerId },
        { $set: { approvalStatus: 'kicked', isOnline: false, disconnectedAt: new Date() } }
      ).catch(() => {});
      await syncRoomParticipantCount(roomId, state.approvedPeers.size);
    });

    socket.on('room:close', async (payload = {}) => {
      const roomId = String(payload.roomId || '').toUpperCase().trim();
      const state = activeRooms.get(roomId);
      if (!state || state.ownerSocketId !== socket.id) return;

      await Room.updateOne(
        { roomId },
        { $set: { status: 'closed', activeParticipantCount: 0 } }
      ).catch(() => {});

      await DeviceSession.updateMany(
        { roomId, isOnline: true },
        { $set: { isOnline: false, disconnectedAt: new Date() } }
      ).catch(() => {});

      io.to(`room:${roomId}`).emit('room:closed', {
        roomId,
        reason: 'Room closed by the host.',
      });

      for (const peer of state.approvedPeers.values()) {
        socketIndex.delete(peer.socketId);
        const s = io.sockets.sockets.get(peer.socketId);
        if (s) s.leave(`room:${roomId}`);
      }
      for (const pending of state.pendingRequests.values()) {
        socketIndex.delete(pending.socketId);
      }
      activeRooms.delete(roomId);
    });

    socket.on('room:leave', async () => {
      await detachPreviousRoom();
    });

    socket.on('disconnect', async () => {
      await detachPreviousRoom();
    });
  });
}
