import {
  CONTROL_CHANNEL_LABEL,
  DATA_CHANNEL_LABEL,
  ControlMessageType,
  decodeControlMessage,
  encodeControlMessage,
} from './DataChannelProtocol.js';

/**
 * Manages full-mesh RTCPeerConnection instances (up to 4 room peers).
 * Uses deterministic offer initiation + polite-peer rollback to eliminate SDP glare.
 */
export class PeerManager {
  constructor({ selfPeerId, socket, iceConfig, callbacks }) {
    this.selfPeerId = selfPeerId;
    this.socket = socket;
    this.iceConfig = iceConfig || {
      iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
      iceTransportPolicy: 'all',
    };
    this.callbacks = callbacks || {};
    this.roomId = null;
    this.peers = new Map(); // remotePeerId -> peerEntry
    this.preEntryCandidates = new Map(); // remotePeerId -> candidate[] arriving before peer entry exists
  }

  setRoom(roomId) {
    this.roomId = roomId;
  }

  updateIceConfig(iceConfig) {
    if (iceConfig) {
      this.iceConfig = iceConfig;
    }
  }

  isPoliteFor(remotePeerId) {
    // Lexicographically smaller peerId is polite; larger peerId initiates offers on tie/join
    return this.selfPeerId < remotePeerId;
  }

  shouldInitiateOffer(remotePeerId) {
    return this.selfPeerId > remotePeerId;
  }

  getPeerEntry(remotePeerId) {
    return this.peers.get(remotePeerId) || null;
  }

  getDataChannel(remotePeerId, label = DATA_CHANNEL_LABEL) {
    const entry = this.peers.get(remotePeerId);
    if (!entry) return null;
    return label === CONTROL_CHANNEL_LABEL ? entry.controlChannel : entry.dataChannel;
  }

  sendControl(remotePeerId, type, payload = {}) {
    const entry = this.peers.get(remotePeerId);
    const channel = entry?.controlChannel;
    if (!channel || channel.readyState !== 'open') {
      return false;
    }
    channel.send(encodeControlMessage(type, payload));
    return true;
  }

  broadcastControl(type, payload = {}, excludePeerId = null) {
    const deliveredTo = [];
    for (const [peerId] of this.peers.entries()) {
      if (peerId === excludePeerId) continue;
      if (this.sendControl(peerId, type, payload)) {
        deliveredTo.push(peerId);
      }
    }
    return deliveredTo;
  }

  async connectToPeer(remotePeerMeta, forceOffer = false) {
    const remotePeerId = remotePeerMeta.peerId;
    if (!remotePeerId || remotePeerId === this.selfPeerId) return null;

    if (this.peers.has(remotePeerId)) {
      return this.peers.get(remotePeerId);
    }

    const pc = new RTCPeerConnection({
      iceServers: this.iceConfig.iceServers,
      iceTransportPolicy: this.iceConfig.iceTransportPolicy || 'all',
    });

    const preBuffered = this.preEntryCandidates.get(remotePeerId) || [];
    this.preEntryCandidates.delete(remotePeerId);

    const entry = {
      peerId: remotePeerId,
      deviceName: remotePeerMeta.deviceName || 'Peer Device',
      role: remotePeerMeta.role || 'participant',
      pc,
      controlChannel: null,
      dataChannel: null,
      makingOffer: false,
      ignoreOffer: false,
      pendingCandidates: [...preBuffered],
      connectedAt: null,
      stats: {
        connectionState: pc.connectionState,
        iceConnectionState: pc.iceConnectionState,
        iceGatheringState: pc.iceGatheringState,
        signalingState: pc.signalingState,
        controlChannelState: 'connecting',
        dataChannelState: 'connecting',
        candidateType: 'unknown',
        remoteCandidateType: 'unknown',
        connectionMode: 'unknown',
        protocol: '—',
        localAddress: '—',
        remoteAddress: '—',
        rttMs: null,
        bytesSent: 0,
        bytesReceived: 0,
        gatheredLocalTypes: [],
        gatheredRemoteTypes: [],
        usesMdns: false,
        iceError: null,
      },
      pingTimer: null,
      statsTimer: null,
    };

    this.peers.set(remotePeerId, entry);
    this._emitPeerState(remotePeerId);

    const attachChannelHandlers = (channel) => {
      if (channel.label === CONTROL_CHANNEL_LABEL) {
        entry.controlChannel = channel;
        channel.onopen = () => {
          entry.stats.controlChannelState = channel.readyState;
          this._startPingLoop(entry);
          this._emitPeerState(remotePeerId);
          this._maybeNotifyBothChannelsReady(remotePeerId, entry);
        };
        channel.onclose = () => {
          entry.stats.controlChannelState = channel.readyState;
          this._stopPingLoop(entry);
          this._emitPeerState(remotePeerId);
        };
        channel.onerror = (err) => {
          console.warn(`[WebRTC] Control channel error (${remotePeerId}):`, err);
        };
        channel.onmessage = (event) => {
          const msg = decodeControlMessage(event.data);
          if (!msg) return;
          if (msg.type === ControlMessageType.PING) {
            this.sendControl(remotePeerId, ControlMessageType.PONG, { pingTs: msg.pingTs });
            return;
          }
          if (msg.type === ControlMessageType.PONG && typeof msg.pingTs === 'number') {
            entry.stats.rttMs = Math.max(0, Math.round(performance.now() - msg.pingTs));
            this._emitPeerState(remotePeerId);
            return;
          }
          this.callbacks.onControlMessage?.(remotePeerId, msg, entry);
        };
      } else if (channel.label === DATA_CHANNEL_LABEL) {
        entry.dataChannel = channel;
        channel.binaryType = 'arraybuffer';
        channel.bufferedAmountLowThreshold = 256 * 1024;
        channel.onopen = () => {
          entry.stats.dataChannelState = channel.readyState;
          this._emitPeerState(remotePeerId);
          this._maybeNotifyBothChannelsReady(remotePeerId, entry);
        };
        channel.onclose = () => {
          entry.stats.dataChannelState = channel.readyState;
          this._emitPeerState(remotePeerId);
          this.callbacks.onDataChannelClosed?.(remotePeerId, entry);
        };
        channel.onerror = (err) => {
          console.warn(`[WebRTC] Data channel error (${remotePeerId}):`, err);
        };
        channel.onmessage = (event) => {
          this.callbacks.onDataMessage?.(remotePeerId, event.data, entry);
        };
      }
    };

    pc.ondatachannel = (event) => {
      attachChannelHandlers(event.channel);
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && this.roomId) {
        const candStr = event.candidate.candidate || '';
        const typMatch = candStr.match(/\btyp\s+(\w+)/);
        const candType = event.candidate.type || (typMatch ? typMatch[1] : null);
        if (candType && !entry.stats.gatheredLocalTypes.includes(candType)) {
          entry.stats.gatheredLocalTypes = [...entry.stats.gatheredLocalTypes, candType];
        }
        if (candStr.includes('.local')) {
          entry.stats.usesMdns = true;
        }
        this.socket.emit('webrtc:ice-candidate', {
          roomId: this.roomId,
          targetPeerId: remotePeerId,
          candidate: event.candidate.toJSON(),
        });
        this._emitPeerState(remotePeerId);
      }
    };

    pc.onicecandidateerror = (event) => {
      if (event?.errorCode) {
        entry.stats.iceError = `${event.errorCode} (${event.url || 'ICE'}): ${event.errorText || 'Candidate gathering error'}`;
        this._emitPeerState(remotePeerId);
      }
    };

    pc.onicegatheringstatechange = () => {
      entry.stats.iceGatheringState = pc.iceGatheringState;
      this._emitPeerState(remotePeerId);
    };

    pc.onsignalingstatechange = () => {
      entry.stats.signalingState = pc.signalingState;
      this._emitPeerState(remotePeerId);
    };

    pc.oniceconnectionstatechange = () => {
      entry.stats.iceConnectionState = pc.iceConnectionState;
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        if (!entry.connectedAt) entry.connectedAt = Date.now();
        this._refreshStats(entry);
      } else if (
        pc.iceConnectionState === 'disconnected' ||
        pc.iceConnectionState === 'failed'
      ) {
        this._refreshStats(entry);
        this.callbacks.onPeerInterrupted?.(remotePeerId, pc.iceConnectionState);
      }
      this._emitPeerState(remotePeerId);
    };

    pc.onconnectionstatechange = () => {
      entry.stats.connectionState = pc.connectionState;
      if (pc.connectionState === 'connected') {
        if (!entry.connectedAt) entry.connectedAt = Date.now();
        this._refreshStats(entry);
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        this._refreshStats(entry);
        this.callbacks.onPeerInterrupted?.(remotePeerId, pc.connectionState);
      }
      this._emitPeerState(remotePeerId);
    };

    entry.statsTimer = setInterval(() => {
      if (pc.connectionState === 'connected' || pc.iceConnectionState === 'connected') {
        this._refreshStats(entry);
      }
    }, 2000);

    const initiator = forceOffer || this.shouldInitiateOffer(remotePeerId);
    if (initiator) {
      const control = pc.createDataChannel(CONTROL_CHANNEL_LABEL, { ordered: true });
      const data = pc.createDataChannel(DATA_CHANNEL_LABEL, { ordered: true });
      attachChannelHandlers(control);
      attachChannelHandlers(data);
      await this._createAndSendOffer(entry);
    }

    return entry;
  }

  async _createAndSendOffer(entry, iceRestart = false) {
    if (!this.roomId) return;
    try {
      entry.makingOffer = true;
      const offer = await entry.pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      if (entry.pc.signalingState !== 'stable' && !iceRestart) {
        return;
      }
      await entry.pc.setLocalDescription(offer);
      this.socket.emit('webrtc:offer', {
        roomId: this.roomId,
        targetPeerId: entry.peerId,
        sdp: entry.pc.localDescription.toJSON(),
      });
    } catch (err) {
      console.error(`[WebRTC] Offer error (${entry.peerId}):`, err);
    } finally {
      entry.makingOffer = false;
    }
  }

  async handleIncomingOffer(fromPeerId, sdp, remotePeerMeta = {}) {
    let entry = this.peers.get(fromPeerId);
    if (!entry) {
      entry = await this.connectToPeer(
        { peerId: fromPeerId, deviceName: remotePeerMeta.deviceName || 'Peer', role: remotePeerMeta.role },
        false
      );
    }
    if (!entry) return;

    const pc = entry.pc;
    const offerCollision = entry.makingOffer || pc.signalingState !== 'stable';
    const polite = this.isPoliteFor(fromPeerId);
    entry.ignoreOffer = !polite && offerCollision;
    if (entry.ignoreOffer) {
      return;
    }

    try {
      if (offerCollision && pc.signalingState !== 'stable') {
        await pc.setLocalDescription({ type: 'rollback' });
      }
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this._flushPendingCandidates(entry);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.socket.emit('webrtc:answer', {
        roomId: this.roomId,
        targetPeerId: fromPeerId,
        sdp: pc.localDescription.toJSON(),
      });
    } catch (err) {
      console.error(`[WebRTC] Handle offer error (${fromPeerId}):`, err);
    }
  }

  async handleIncomingAnswer(fromPeerId, sdp) {
    const entry = this.peers.get(fromPeerId);
    if (!entry) return;
    try {
      if (entry.pc.signalingState === 'have-local-offer') {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await this._flushPendingCandidates(entry);
      }
    } catch (err) {
      console.error(`[WebRTC] Handle answer error (${fromPeerId}):`, err);
    }
  }

  async handleIncomingIceCandidate(fromPeerId, candidate) {
    if (!candidate) return;
    const entry = this.peers.get(fromPeerId);
    if (!entry) {
      // Buffer ICE candidates arriving before peer entry initialization completes
      const queue = this.preEntryCandidates.get(fromPeerId) || [];
      queue.push(candidate);
      this.preEntryCandidates.set(fromPeerId, queue);
      return;
    }
    const candStr = candidate.candidate || '';
    const typMatch = candStr.match(/\btyp\s+(\w+)/);
    if (typMatch && !entry.stats.gatheredRemoteTypes.includes(typMatch[1])) {
      entry.stats.gatheredRemoteTypes = [...entry.stats.gatheredRemoteTypes, typMatch[1]];
    }
    if (candStr.includes('.local')) {
      entry.stats.usesMdns = true;
    }
    try {
      if (entry.ignoreOffer) return;
      if (entry.pc.remoteDescription && entry.pc.remoteDescription.type) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } else {
        entry.pendingCandidates.push(candidate);
      }
      this._emitPeerState(fromPeerId);
    } catch (err) {
      if (!entry.ignoreOffer) {
        console.warn(`[WebRTC] Failed adding ICE candidate (${fromPeerId}):`, err.message);
      }
    }
  }

  async _flushPendingCandidates(entry) {
    while (entry.pendingCandidates.length > 0) {
      const candidate = entry.pendingCandidates.shift();
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn('[WebRTC] Buffered ICE candidate skipped:', err.message);
      }
    }
  }

  async restartIce(remotePeerId) {
    const entry = this.peers.get(remotePeerId);
    if (!entry) return;
    await this._createAndSendOffer(entry, true);
  }

  _maybeNotifyBothChannelsReady(remotePeerId, entry) {
    if (
      entry.controlChannel?.readyState === 'open' &&
      entry.dataChannel?.readyState === 'open'
    ) {
      this.callbacks.onChannelReady?.(remotePeerId, entry);
    }
  }

  _startPingLoop(entry) {
    this._stopPingLoop(entry);
    entry.pingTimer = setInterval(() => {
      if (entry.controlChannel?.readyState === 'open') {
        this.sendControl(entry.peerId, ControlMessageType.PING, {
          pingTs: performance.now(),
        });
      }
    }, 3000);
  }

  _stopPingLoop(entry) {
    if (entry.pingTimer) {
      clearInterval(entry.pingTimer);
      entry.pingTimer = null;
    }
  }

  async _refreshStats(entry) {
    try {
      const report = await entry.pc.getStats();
      let selectedPair = null;
      const localCandidates = new Map();
      const remoteCandidates = new Map();

      report.forEach((stat) => {
        if (stat.type === 'local-candidate') {
          localCandidates.set(stat.id, stat);
        } else if (stat.type === 'remote-candidate') {
          remoteCandidates.set(stat.id, stat);
        } else if (stat.type === 'transport' && stat.selectedCandidatePairId) {
          selectedPair = report.get(stat.selectedCandidatePairId) || selectedPair;
        }
      });

      if (!selectedPair) {
        report.forEach((stat) => {
          if (
            stat.type === 'candidate-pair' &&
            (stat.nominated || stat.state === 'succeeded')
          ) {
            selectedPair = stat;
          }
        });
      }

      if (selectedPair) {
        const local = localCandidates.get(selectedPair.localCandidateId);
        const remote = remoteCandidates.get(selectedPair.remoteCandidateId);
        const localType = local?.candidateType || 'unknown';
        const remoteType = remote?.candidateType || 'unknown';

        entry.stats.candidateType = localType;
        entry.stats.remoteCandidateType = remoteType;
        entry.stats.connectionMode =
          localType === 'relay' || remoteType === 'relay' ? 'turn_relay' : 'direct_p2p';
        entry.stats.protocol = local?.protocol?.toUpperCase() || '—';
        entry.stats.localAddress = local?.address
          ? `${local.address}:${local.port}`
          : local?.ip
          ? `${local.ip}:${local.port}`
          : 'mDNS / Masked';
        entry.stats.remoteAddress = remote?.address
          ? `${remote.address}:${remote.port}`
          : remote?.ip
          ? `${remote.ip}:${remote.port}`
          : 'Masked';
        entry.stats.bytesSent = selectedPair.bytesSent || entry.stats.bytesSent;
        entry.stats.bytesReceived = selectedPair.bytesReceived || entry.stats.bytesReceived;

        if (typeof selectedPair.currentRoundTripTime === 'number') {
          entry.stats.rttMs = Math.round(selectedPair.currentRoundTripTime * 1000);
        }
      }

      this._emitPeerState(entry.peerId);
    } catch {
      // Ignore stats error if connection is closing
    }
  }

  _emitPeerState(remotePeerId) {
    const entry = this.peers.get(remotePeerId);
    if (!entry) return;
    this.callbacks.onPeerStateChange?.(remotePeerId, {
      peerId: entry.peerId,
      deviceName: entry.deviceName,
      role: entry.role,
      connectedAt: entry.connectedAt,
      bufferedAmount: entry.dataChannel?.bufferedAmount || 0,
      maxMessageSize: entry.pc.sctp?.maxMessageSize || 65536,
      ...entry.stats,
    });
  }

  closePeer(remotePeerId) {
    const entry = this.peers.get(remotePeerId);
    if (!entry) return;
    this._stopPingLoop(entry);
    if (entry.statsTimer) {
      clearInterval(entry.statsTimer);
      entry.statsTimer = null;
    }
    try {
      entry.controlChannel?.close();
    } catch {}
    try {
      entry.dataChannel?.close();
    } catch {}
    try {
      entry.pc.close();
    } catch {}
    this.peers.delete(remotePeerId);
    this.callbacks.onPeerRemoved?.(remotePeerId);
  }

  destroyAll() {
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
    this.preEntryCandidates.clear();
    this.roomId = null;
  }
}
