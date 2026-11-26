import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getSignalingSocket } from '../services/socket.js';
import { extractApiError, netdropApi } from '../services/api.js';
import { PeerManager } from '../webrtc/PeerManager.js';
import { FileTransferEngine } from '../webrtc/FileTransferEngine.js';
import { ControlMessageType } from '../webrtc/DataChannelProtocol.js';
import { sanitizeDeviceName } from '../utils/fileValidation.js';
import { generateUuid } from '../utils/uuid.js';

const NetDropContext = createContext(null);

function getOrCreateTabPeerId() {
  const key = 'netdrop_tab_peer_id';
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = `peer_${generateUuid().replace(/-/g, '').slice(0, 16)}`;
    sessionStorage.setItem(key, id);
  }
  return id;
}

function getDefaultDeviceName() {
  const saved = localStorage.getItem('netdrop_device_name');
  if (saved) return saved;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Android/i.test(ua)) return 'Android Device';
  if (/iPhone|iPad/i.test(ua)) return 'iOS Device';
  if (/Windows/i.test(ua)) return 'Windows Workstation';
  if (/Mac/i.test(ua)) return 'MacBook Peer';
  if (/Linux/i.test(ua)) return 'Linux Workstation';
  return 'NetDrop Peer';
}

function getEnvIceServers() {
  const stunRaw = (import.meta.env.VITE_STUN_URLS || 'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const servers = [{ urls: stunRaw, username: '', credential: '' }];
  const turnUrl = (import.meta.env.VITE_TURN_URL || '').trim();
  if (turnUrl) {
    servers.push({
      urls: [turnUrl],
      username: (import.meta.env.VITE_TURN_USERNAME || '').trim(),
      credential: (import.meta.env.VITE_TURN_CREDENTIAL || '').trim(),
    });
  }
  return servers;
}

export function NetDropProvider({ children }) {
  const [selfPeerId] = useState(getOrCreateTabPeerId);
  const [deviceName, setDeviceNameState] = useState(getDefaultDeviceName);

  const [socketConnected, setSocketConnected] = useState(false);
  const [serverHealth, setServerHealth] = useState(null);

  const [settings, setSettings] = useState({
    defaultDeviceName: getDefaultDeviceName(),
    publicBaseUrl: (import.meta.env.VITE_PUBLIC_APP_URL || '').trim(),
    iceServers: getEnvIceServers(),
    iceTransportPolicy: 'all',
    chunkSizeBytes: 65536,
    highWaterMarkBytes: 1048576,
    maxFileSizeMB: 500,
    blockExecutables: true,
    requireApprovalDefault: true,
    defaultRoomExpiryMinutes: 60,
  });

  // Active Room & Credentials
  const [room, setRoom] = useState(null);
  const [roomRole, setRoomRole] = useState(null); // 'owner' | 'participant'
  const [roomToken, setRoomToken] = useState(() => sessionStorage.getItem('netdrop_room_token') || '');
  const [ownerSecret, setOwnerSecret] = useState(() => sessionStorage.getItem('netdrop_owner_secret') || '');
  const [joinStatus, setJoinStatus] = useState('idle'); // idle | validating | waiting_approval | joined | rejected | error
  const [joinError, setJoinError] = useState('');

  // Pending approvals (for room owner)
  const [pendingRequests, setPendingRequests] = useState([]);

  // Live Peers & WebRTC Stats
  const [peersMap, setPeersMap] = useState({});
  const peersMetaRef = useRef(new Map());

  // Transfers & Chat
  const [transfers, setTransfers] = useState({ outgoing: [], incoming: [] });
  const [chatMessages, setChatMessages] = useState([]);
  const [toasts, setToasts] = useState([]);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const deviceNameRef = useRef(deviceName);
  deviceNameRef.current = deviceName;
  const roomRef = useRef(room);
  roomRef.current = room;

  const addToast = useCallback((toast) => {
    const id = generateUuid();
    setToasts((prev) => [...prev.slice(-4), { id, ...toast }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, toast.durationMs || 5000);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const setDeviceName = useCallback((nextName) => {
    const clean = sanitizeDeviceName(nextName, 'NetDrop Peer');
    setDeviceNameState(clean);
    localStorage.setItem('netdrop_device_name', clean);
  }, []);

  const socket = useMemo(() => getSignalingSocket(), []);

  // Initialize PeerManager and FileTransferEngine singletons for the session
  const peerManagerRef = useRef(null);
  const transferEngineRef = useRef(null);

  if (!peerManagerRef.current) {
    peerManagerRef.current = new PeerManager({
      selfPeerId,
      socket,
      iceConfig: {
        iceServers: settings.iceServers,
        iceTransportPolicy: settings.iceTransportPolicy,
      },
      callbacks: {},
    });
  }

  if (!transferEngineRef.current) {
    transferEngineRef.current = new FileTransferEngine({
      peerManager: peerManagerRef.current,
      selfPeerId,
      selfDeviceName: deviceName,
      getSettings: () => settingsRef.current,
      onUpdate: (snapshot) => setTransfers(snapshot),
      onPersistMetadata: (meta) => {
        netdropApi.recordTransfer(meta).catch((err) => {
          console.warn('[NetDrop] Failed recording transfer metadata:', err.message);
        });
      },
    });
  }

  // Wire callbacks between PeerManager, FileTransferEngine, and Chat
  useEffect(() => {
    const pm = peerManagerRef.current;
    const engine = transferEngineRef.current;

    pm.callbacks = {
      onPeerStateChange: (peerId, stats) => {
        setPeersMap((prev) => ({ ...prev, [peerId]: stats }));
      },
      onPeerRemoved: (peerId) => {
        setPeersMap((prev) => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
      },
      onChannelReady: (peerId, entry) => {
        engine.checkAutoResumeForPeer(peerId);
        addToast({
          type: 'success',
          title: 'P2P DataChannel Ready',
          message: `Direct encrypted channel open with ${entry.deviceName}.`,
        });
      },
      onDataChannelClosed: (peerId) => {
        engine.markPeerTransfersInterrupted(peerId, 'WebRTC DataChannel closed');
      },
      onPeerInterrupted: (peerId, state) => {
        engine.markPeerTransfersInterrupted(peerId, `ICE/Peer state became ${state}`);
      },
      onControlMessage: (remotePeerId, msg, entry) => {
        if (msg.type === ControlMessageType.CHAT_MESSAGE) {
          setChatMessages((prev) => [
            ...prev,
            {
              id: msg.id || generateUuid(),
              senderPeerId: remotePeerId,
              senderDevice: entry?.deviceName || msg.senderDevice || 'Peer',
              text: String(msg.text || ''),
              targetPeerId: msg.targetPeerId || 'all',
              timestamp: msg.ts || Date.now(),
              isSelf: false,
            },
          ]);
          return;
        }
        if (msg.type === ControlMessageType.FILE_OFFER) {
          addToast({
            type: 'info',
            title: 'Incoming File Offer',
            message: `${entry?.deviceName || 'Peer'} wants to send "${msg.fileName}".`,
          });
        }
        engine.handleControlMessage(remotePeerId, msg, entry);
      },
      onDataMessage: (remotePeerId, data) => {
        if (data instanceof ArrayBuffer) {
          engine.handleIncomingDataFrame(remotePeerId, data);
        }
      },
    };

    engine.loadStoredTransfers().catch((err) => {
      console.warn('[NetDrop] IndexedDB preload error:', err.message);
    });
  }, [addToast]);

  useEffect(() => {
    transferEngineRef.current?.setIdentity({
      selfPeerId,
      selfDeviceName: deviceName,
      roomId: room?.roomId || null,
    });
  }, [selfPeerId, deviceName, room]);

  // Fetch initial backend settings and health
  const refreshServerConfig = useCallback(async () => {
    try {
      const [healthRes, settingsRes] = await Promise.all([
        netdropApi.getHealth(),
        netdropApi.getSettings(),
      ]);
      setServerHealth(healthRes);
      if (settingsRes?.settings) {
        setSettings((prev) => {
          const merged = { ...prev, ...settingsRes.settings };
          peerManagerRef.current?.updateIceConfig({
            iceServers: merged.iceServers,
            iceTransportPolicy: merged.iceTransportPolicy,
          });
          return merged;
        });
      }
    } catch {
      // Server may be booting or unreachable
    }
  }, []);

  useEffect(() => {
    refreshServerConfig();
  }, [refreshServerConfig]);

  // Socket.IO signaling lifecycle
  useEffect(() => {
    const pm = peerManagerRef.current;
    const engine = transferEngineRef.current;

    const onConnect = () => {
      setSocketConnected(true);
      // Auto-rejoin active room after temporary socket drop (important for resume test)
      const activeRoom = roomRef.current;
      const savedToken = sessionStorage.getItem('netdrop_room_token');
      const savedOwnerSecret = sessionStorage.getItem('netdrop_owner_secret');
      if (activeRoom?.roomId) {
        if (savedOwnerSecret) {
          socket.emit('room:host-join', {
            roomId: activeRoom.roomId,
            ownerSecret: savedOwnerSecret,
            peerId: selfPeerId,
            deviceName: deviceNameRef.current,
          });
        } else if (savedToken) {
          socket.emit('room:request-join', {
            roomId: activeRoom.roomId,
            roomToken: savedToken,
            peerId: selfPeerId,
            deviceName: deviceNameRef.current,
          });
        }
      }
    };

    const onDisconnect = () => {
      setSocketConnected(false);
    };

    const onWaitingApproval = (data) => {
      setJoinStatus('waiting_approval');
      setJoinError('');
      addToast({
        type: 'info',
        title: 'Approval Required',
        message: `Waiting for room host to approve "${deviceNameRef.current}" (${data.roomId}).`,
      });
    };

    const onApprovalRequired = ({ request }) => {
      setPendingRequests((prev) => {
        if (prev.some((r) => r.requestId === request.requestId)) return prev;
        return [...prev, request];
      });
      addToast({
        type: 'info',
        title: 'Participant Join Request',
        message: `"${request.deviceName}" wants to join your sharing room.`,
      });
    };

    const onApprovalCancelled = ({ requestId }) => {
      setPendingRequests((prev) => prev.filter((r) => r.requestId !== requestId));
    };

    const onRoomJoined = async (data) => {
      setRoom(data.room);
      setRoomRole(data.role);
      setJoinStatus('joined');
      setJoinError('');
      setPendingRequests(data.pendingRequests || []);
      pm.setRoom(data.roomId);
      engine.setIdentity({
        selfPeerId,
        selfDeviceName: deviceNameRef.current,
        roomId: data.roomId,
      });

      for (const peer of data.peers || []) {
        peersMetaRef.current.set(peer.peerId, peer);
        await pm.connectToPeer(peer);
      }
    };

    const onPeerJoined = async ({ peer }) => {
      peersMetaRef.current.set(peer.peerId, peer);
      await pm.connectToPeer(peer);
      addToast({
        type: 'info',
        title: 'Peer Joined Room',
        message: `${peer.deviceName} joined. Establishing WebRTC DataChannel...`,
      });
    };

    const onPeerLeft = ({ peerId, deviceName: leftName, kicked }) => {
      peersMetaRef.current.delete(peerId);
      engine.markPeerTransfersInterrupted(
        peerId,
        kicked ? 'Participant removed by host' : 'Peer left room'
      );
      pm.closePeer(peerId);
      addToast({
        type: 'warning',
        title: kicked ? 'Peer Removed' : 'Peer Disconnected',
        message: `${leftName || 'Participant'} left the room.`,
      });
    };

    const onWebRtcOffer = async ({ fromPeerId, sdp }) => {
      const meta = peersMetaRef.current.get(fromPeerId) || {};
      await pm.handleIncomingOffer(fromPeerId, sdp, meta);
    };

    const onWebRtcAnswer = async ({ fromPeerId, sdp }) => {
      await pm.handleIncomingAnswer(fromPeerId, sdp);
    };

    const onWebRtcIce = async ({ fromPeerId, candidate }) => {
      await pm.handleIncomingIceCandidate(fromPeerId, candidate);
    };

    const onJoinRejected = ({ reason }) => {
      setJoinStatus('rejected');
      setJoinError(reason || 'Join request rejected by host.');
      addToast({ type: 'error', title: 'Access Declined', message: reason });
    };

    const onKicked = ({ reason }) => {
      pm.destroyAll();
      setRoom(null);
      setRoomRole(null);
      setJoinStatus('error');
      setJoinError(reason || 'You were removed from the room.');
      addToast({ type: 'error', title: 'Removed from Room', message: reason });
    };

    const onRoomClosed = ({ reason }) => {
      pm.destroyAll();
      setRoom(null);
      setRoomRole(null);
      setPendingRequests([]);
      setJoinStatus('idle');
      sessionStorage.removeItem('netdrop_owner_secret');
      sessionStorage.removeItem('netdrop_room_token');
      addToast({
        type: 'warning',
        title: 'Room Closed',
        message: reason || 'The sharing room has closed.',
      });
    };

    const onRoomError = ({ message }) => {
      setJoinStatus('error');
      setJoinError(message || 'Room signaling error.');
      addToast({ type: 'error', title: 'Room Error', message });
    };

    setSocketConnected(socket.connected);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:waiting-approval', onWaitingApproval);
    socket.on('room:approval-required', onApprovalRequired);
    socket.on('room:approval-cancelled', onApprovalCancelled);
    socket.on('room:joined', onRoomJoined);
    socket.on('room:peer-joined', onPeerJoined);
    socket.on('room:peer-left', onPeerLeft);
    socket.on('webrtc:offer', onWebRtcOffer);
    socket.on('webrtc:answer', onWebRtcAnswer);
    socket.on('webrtc:ice-candidate', onWebRtcIce);
    socket.on('room:join-rejected', onJoinRejected);
    socket.on('room:kicked', onKicked);
    socket.on('room:closed', onRoomClosed);
    socket.on('room:error', onRoomError);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:waiting-approval', onWaitingApproval);
      socket.off('room:approval-required', onApprovalRequired);
      socket.off('room:approval-cancelled', onApprovalCancelled);
      socket.off('room:joined', onRoomJoined);
      socket.off('room:peer-joined', onPeerJoined);
      socket.off('room:peer-left', onPeerLeft);
      socket.off('webrtc:offer', onWebRtcOffer);
      socket.off('webrtc:answer', onWebRtcAnswer);
      socket.off('webrtc:ice-candidate', onWebRtcIce);
      socket.off('room:join-rejected', onJoinRejected);
      socket.off('room:kicked', onKicked);
      socket.off('room:closed', onRoomClosed);
      socket.off('room:error', onRoomError);
    };
  }, [socket, selfPeerId, addToast]);

  const createSharingRoom = useCallback(
    async (options) => {
      const payload = {
        ...options,
        ownerPeerId: selfPeerId,
        ownerDeviceName: deviceNameRef.current,
      };
      const res = await netdropApi.createRoom(payload);
      peerManagerRef.current.destroyAll();
      setChatMessages([]);
      setRoomToken(res.roomToken);
      setOwnerSecret(res.ownerSecret);
      sessionStorage.setItem('netdrop_room_token', res.roomToken);
      sessionStorage.setItem('netdrop_owner_secret', res.ownerSecret);
      setRoom(res.room);
      setRoomRole('owner');
      setJoinStatus('joined');
      setJoinError('');

      socket.emit('room:host-join', {
        roomId: res.room.roomId,
        ownerSecret: res.ownerSecret,
        peerId: selfPeerId,
        deviceName: deviceNameRef.current,
      });

      return res;
    },
    [selfPeerId, socket]
  );

  const joinSharingRoom = useCallback(
    async ({ roomId, roomToken: token, passcode }) => {
      const normalizedId = String(roomId || '').toUpperCase().trim();
      const trimmedToken = String(token || '').trim();
      setJoinStatus('validating');
      setJoinError('');

      try {
        await netdropApi.validateRoomJoin(normalizedId, {
          roomToken: trimmedToken,
          passcode: passcode || undefined,
        });

        peerManagerRef.current.destroyAll();
        setChatMessages([]);
        setRoomToken(trimmedToken);
        setOwnerSecret('');
        sessionStorage.setItem('netdrop_room_token', trimmedToken);
        sessionStorage.removeItem('netdrop_owner_secret');

        socket.emit('room:request-join', {
          roomId: normalizedId,
          roomToken: trimmedToken,
          passcode: passcode || undefined,
          peerId: selfPeerId,
          deviceName: deviceNameRef.current,
        });
      } catch (err) {
        const msg = extractApiError(err, 'Unable to validate room credentials.');
        setJoinStatus('error');
        setJoinError(msg);
        throw new Error(msg);
      }
    },
    [selfPeerId, socket]
  );

  const decideApproval = useCallback(
    (requestId, approved) => {
      if (!room?.roomId) return;
      socket.emit('room:approval-decision', {
        roomId: room.roomId,
        requestId,
        approved,
      });
      setPendingRequests((prev) => prev.filter((r) => r.requestId !== requestId));
    },
    [room, socket]
  );

  const kickPeer = useCallback(
    (targetPeerId) => {
      if (!room?.roomId) return;
      socket.emit('room:kick-peer', {
        roomId: room.roomId,
        targetPeerId,
      });
    },
    [room, socket]
  );

  const leaveRoom = useCallback(() => {
    if (room?.roomId) {
      socket.emit('room:leave', { roomId: room.roomId });
    }
    peerManagerRef.current.destroyAll();
    setRoom(null);
    setRoomRole(null);
    setPendingRequests([]);
    setJoinStatus('idle');
    setJoinError('');
    setRoomToken('');
    setOwnerSecret('');
    sessionStorage.removeItem('netdrop_room_token');
    sessionStorage.removeItem('netdrop_owner_secret');
  }, [room, socket]);

  const closeRoomAsOwner = useCallback(async () => {
    if (!room?.roomId) return;
    socket.emit('room:close', { roomId: room.roomId });
    if (ownerSecret) {
      await netdropApi.closeRoom(room.roomId, ownerSecret).catch(() => {});
    }
    peerManagerRef.current.destroyAll();
    setRoom(null);
    setRoomRole(null);
    setPendingRequests([]);
    setJoinStatus('idle');
    sessionStorage.removeItem('netdrop_room_token');
    sessionStorage.removeItem('netdrop_owner_secret');
  }, [room, ownerSecret, socket]);

  const sendChatMessage = useCallback(
    (text, targetPeerId = 'all') => {
      const trimmed = (text || '').trim();
      if (!trimmed) return false;
      const msgId = generateUuid();
      const payload = {
        id: msgId,
        text: trimmed,
        senderDevice: deviceNameRef.current,
        targetPeerId,
      };

      let sentAny = false;
      if (targetPeerId === 'all') {
        const delivered = peerManagerRef.current.broadcastControl(
          ControlMessageType.CHAT_MESSAGE,
          payload
        );
        sentAny = delivered.length > 0;
      } else {
        sentAny = peerManagerRef.current.sendControl(
          targetPeerId,
          ControlMessageType.CHAT_MESSAGE,
          payload
        );
      }

      if (sentAny) {
        setChatMessages((prev) => [
          ...prev,
          {
            id: msgId,
            senderPeerId: selfPeerId,
            senderDevice: deviceNameRef.current,
            text: trimmed,
            targetPeerId,
            timestamp: Date.now(),
            isSelf: true,
          },
        ]);
      }
      return sentAny;
    },
    [selfPeerId]
  );

  const saveSettings = useCallback(
    async (newSettings) => {
      const res = await netdropApi.updateSettings(newSettings);
      if (res?.settings) {
        setSettings(res.settings);
        peerManagerRef.current.updateIceConfig({
          iceServers: res.settings.iceServers,
          iceTransportPolicy: res.settings.iceTransportPolicy,
        });
        addToast({
          type: 'success',
          title: 'Settings Saved',
          message: 'WebRTC ICE & transfer preferences synced.',
        });
      }
      return res.settings;
    },
    [addToast]
  );

  const peersList = useMemo(() => Object.values(peersMap), [peersMap]);
  const openChannelPeers = useMemo(
    () =>
      peersList.filter(
        (p) => p.controlChannelState === 'open' && p.dataChannelState === 'open'
      ),
    [peersList]
  );

  const value = {
    selfPeerId,
    deviceName,
    setDeviceName,
    socketConnected,
    serverHealth,
    refreshServerConfig,
    settings,
    saveSettings,
    room,
    roomRole,
    roomToken,
    ownerSecret,
    joinStatus,
    joinError,
    pendingRequests,
    peersList,
    openChannelPeers,
    transfers,
    chatMessages,
    toasts,
    addToast,
    dismissToast,
    createSharingRoom,
    joinSharingRoom,
    decideApproval,
    kickPeer,
    leaveRoom,
    closeRoomAsOwner,
    sendChatMessage,
    peerManager: peerManagerRef.current,
    transferEngine: transferEngineRef.current,
  };

  return <NetDropContext.Provider value={value}>{children}</NetDropContext.Provider>;
}

export function useNetDrop() {
  const ctx = useContext(NetDropContext);
  if (!ctx) {
    throw new Error('useNetDrop must be used inside NetDropProvider');
  }
  return ctx;
}
