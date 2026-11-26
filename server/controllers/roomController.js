import { Room } from '../models/Room.js';
import { DeviceSession } from '../models/DeviceSession.js';
import {
  generateRoomId,
  generateSecureToken,
  hashPasscode,
  sha256Hex,
  timingSafeHashMatch,
} from '../utils/cryptoUtils.js';
import { sanitizeDeviceName, sanitizeRoomName } from '../utils/sanitize.js';
import { roomIdRegex } from '../utils/validators.js';
import { env } from '../config/env.js';

function serializePublicRoom(room) {
  return {
    roomId: room.roomId,
    roomName: room.roomName,
    ownerDeviceName: room.ownerDeviceName,
    maxParticipants: room.maxParticipants,
    activeParticipantCount: room.activeParticipantCount,
    requireApproval: room.requireApproval,
    hasPasscode: room.hasPasscode,
    maxFileSizeMB: room.maxFileSizeMB,
    allowBroadcast: room.allowBroadcast,
    status: room.isExpired() ? 'expired' : room.status,
    expiresAt: room.expiresAt,
    createdAt: room.createdAt,
  };
}

export async function createRoom(req, res, next) {
  try {
    const data = req.validatedBody;
    let roomId = generateRoomId();
    // Ensure uniqueness
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const existing = await Room.exists({ roomId });
      if (!existing) break;
      roomId = generateRoomId();
    }

    const roomToken = generateSecureToken(24);
    const ownerSecret = generateSecureToken(24);
    const cleanPasscode = data.passcode ? data.passcode.trim() : '';

    const expiresAt = new Date(Date.now() + data.expiresInMinutes * 60 * 1000);

    const room = await Room.create({
      roomId,
      roomName: sanitizeRoomName(data.roomName || `${data.ownerDeviceName}'s Room`),
      tokenHash: sha256Hex(roomToken),
      ownerSecretHash: sha256Hex(ownerSecret),
      passcodeHash: cleanPasscode ? hashPasscode(cleanPasscode, roomId) : null,
      hasPasscode: Boolean(cleanPasscode),
      ownerPeerId: data.ownerPeerId,
      ownerDeviceName: sanitizeDeviceName(data.ownerDeviceName),
      maxParticipants: data.maxParticipants,
      requireApproval: data.requireApproval,
      maxFileSizeMB: data.maxFileSizeMB,
      allowBroadcast: data.allowBroadcast,
      status: 'active',
      activeParticipantCount: 1,
      expiresAt,
    });

    return res.status(201).json({
      success: true,
      room: serializePublicRoom(room),
      // Returned once to the creator; never stored in plaintext in MongoDB
      roomToken,
      ownerSecret,
      publicAppUrl: env.publicAppUrl || null,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getRoomInfo(req, res, next) {
  try {
    const roomId = String(req.params.roomId || '').toUpperCase().trim();
    if (!roomIdRegex.test(roomId)) {
      return res.status(400).json({ success: false, error: 'Invalid room ID format.' });
    }

    const room = await Room.findOne({ roomId });
    if (!room) {
      return res.status(404).json({ success: false, error: 'Room not found.' });
    }

    if (room.isExpired() && room.status === 'active') {
      room.status = 'expired';
      await room.save();
    }

    return res.json({
      success: true,
      room: serializePublicRoom(room),
    });
  } catch (err) {
    return next(err);
  }
}

export async function validateRoomJoin(req, res, next) {
  try {
    const roomId = String(req.params.roomId || '').toUpperCase().trim();
    if (!roomIdRegex.test(roomId)) {
      return res.status(400).json({ success: false, error: 'Invalid room ID format.' });
    }

    const { roomToken, passcode } = req.validatedBody;
    const room = await Room.findOne({ roomId }).select('+tokenHash +passcodeHash');

    if (!room) {
      return res.status(404).json({ success: false, error: 'Room not found.' });
    }

    if (room.isExpired()) {
      if (room.status === 'active') {
        room.status = 'expired';
        await room.save();
      }
      return res.status(410).json({ success: false, error: 'This sharing room has expired.' });
    }

    if (room.status !== 'active') {
      return res.status(410).json({ success: false, error: 'This sharing room is closed.' });
    }

    if (!timingSafeHashMatch(roomToken, room.tokenHash)) {
      return res.status(403).json({
        success: false,
        error: 'Invalid or unauthorized room token.',
      });
    }

    if (room.hasPasscode) {
      const provided = passcode ? passcode.trim() : '';
      const expectedHash = room.passcodeHash;
      const providedHash = provided ? hashPasscode(provided, roomId) : '';
      if (!provided || !expectedHash || providedHash !== expectedHash) {
        return res.status(403).json({
          success: false,
          error: 'Incorrect room passcode.',
        });
      }
    }

    const activeCount = await DeviceSession.countDocuments({
      roomId,
      isOnline: true,
      approvalStatus: 'approved',
    });

    if (activeCount >= room.maxParticipants) {
      return res.status(409).json({
        success: false,
        error: `Room is at maximum capacity (${room.maxParticipants} peers).`,
      });
    }

    return res.json({
      success: true,
      authorized: true,
      room: serializePublicRoom(room),
    });
  } catch (err) {
    return next(err);
  }
}

export async function closeRoom(req, res, next) {
  try {
    const roomId = String(req.params.roomId || '').toUpperCase().trim();
    const ownerSecret = String(req.headers['x-owner-secret'] || req.body?.ownerSecret || '');

    const room = await Room.findOne({ roomId }).select('+ownerSecretHash');
    if (!room) {
      return res.status(404).json({ success: false, error: 'Room not found.' });
    }

    if (!timingSafeHashMatch(ownerSecret, room.ownerSecretHash)) {
      return res.status(403).json({ success: false, error: 'Only the room owner can close this room.' });
    }

    room.status = 'closed';
    room.activeParticipantCount = 0;
    await room.save();

    await DeviceSession.updateMany(
      { roomId, isOnline: true },
      { isOnline: false, disconnectedAt: new Date() }
    );

    const io = req.app.get('io');
    if (io) {
      io.to(`room:${roomId}`).emit('room:closed', {
        roomId,
        reason: 'Room closed by the owner.',
      });
    }

    return res.json({ success: true, message: 'Room closed successfully.' });
  } catch (err) {
    return next(err);
  }
}
