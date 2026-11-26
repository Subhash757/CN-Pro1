import { ControlMessageType, decodeChunkFrame, encodeChunkFrame } from './DataChannelProtocol.js';
import {
  hashChunkBytes,
  hashFileInWorker,
  hashOrderedBuffersInWorker,
  verifyChunkDigest,
} from './hashWorkerClient.js';
import {
  buildTransferStorageKey,
  computeMissingChunkRanges,
  deleteChunksForTransfer,
  deleteStoredTransfer,
  expandChunkRanges,
  getOrderedChunkBuffers,
  getReceivedChunkIndices,
  listStoredTransfers,
  saveChunkData,
  saveTransferState,
} from '../services/indexedDb.js';
import { sanitizeFilename } from '../utils/fileValidation.js';
import { generateUuid } from '../utils/uuid.js';

const DEFAULT_CHUNK_SIZE = 65536; // 64 KB
const DEFAULT_HIGH_WATER_MARK = 1024 * 1024; // 1 MB

/**
 * Orchestrates chunked WebRTC file transfers with:
 * - Web Worker SHA-256 hashing (pre-send and post-reassembly)
 * - Per-chunk 32-byte SHA-256 verification
 * - DataChannel bufferedAmount backpressure control
 * - Windowed CHUNK_ACK + CHUNK_NACK retransmission
 * - IndexedDB persistence & cross-reconnect / re-selected file resume
 */
export class FileTransferEngine {
  constructor({ peerManager, selfPeerId, selfDeviceName, getSettings, onUpdate, onPersistMetadata }) {
    this.peerManager = peerManager;
    this.selfPeerId = selfPeerId;
    this.selfDeviceName = selfDeviceName;
    this.getSettings = getSettings;
    this.onUpdate = onUpdate;
    this.onPersistMetadata = onPersistMetadata;

    this.roomId = null;
    this.outgoing = new Map(); // storageKey -> transfer state
    this.incoming = new Map(); // storageKey -> transfer state
    this.fileHandles = new Map(); // transferId -> File (in-memory only)
    this.rxWriteQueues = new Map(); // storageKey -> Promise chain
  }

  setIdentity({ selfPeerId, selfDeviceName, roomId }) {
    if (selfPeerId) this.selfPeerId = selfPeerId;
    if (selfDeviceName) this.selfDeviceName = selfDeviceName;
    if (roomId !== undefined) this.roomId = roomId;
  }

  async loadStoredTransfers() {
    const rows = await listStoredTransfers();
    for (const row of rows) {
      if (row.direction === 'out' && !this.outgoing.has(row.storageKey)) {
        this.outgoing.set(row.storageKey, {
          ...row,
          hasFileHandle: this.fileHandles.has(row.transferId),
          speedBps: 0,
        });
      } else if (row.direction === 'in' && !this.incoming.has(row.storageKey)) {
        this.incoming.set(row.storageKey, {
          ...row,
          speedBps: 0,
        });
      }
    }
    this._notify();
  }

  getSnapshot() {
    return {
      outgoing: Array.from(this.outgoing.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),
      incoming: Array.from(this.incoming.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),
    };
  }

  _notify() {
    this.onUpdate?.(this.getSnapshot());
  }

  _getPeerStats(peerId) {
    const entry = this.peerManager.getPeerEntry(peerId);
    return {
      connectionType: entry?.stats?.connectionMode || 'unknown',
      candidateType: entry?.stats?.candidateType || 'unknown',
    };
  }

  _emitMetadata(transfer) {
    if (!this.onPersistMetadata || !transfer.roomId) return;
    const netStats = this._getPeerStats(
      transfer.direction === 'out' ? transfer.receiverPeerId : transfer.senderPeerId
    );
    this.onPersistMetadata({
      transferId: transfer.transferId,
      roomId: transfer.roomId,
      fileName: transfer.fileName,
      fileSize: transfer.fileSize,
      fileType: transfer.fileType || 'application/octet-stream',
      fileHash: transfer.fileHash,
      chunkSize: transfer.chunkSize,
      totalChunks: transfer.totalChunks,
      chunksCompleted: transfer.chunksCompleted || 0,
      senderPeerId: transfer.senderPeerId,
      senderDevice: transfer.senderDevice,
      receiverPeerId: transfer.receiverPeerId,
      receiverDevice: transfer.receiverDevice,
      status: transfer.status,
      integrityVerified: Boolean(transfer.integrityVerified),
      resumedCount: transfer.resumedCount || 0,
      durationMs: Math.round(transfer.durationMs || 0),
      averageSpeedBps: Math.round(transfer.averageSpeedBps || 0),
      connectionType: netStats.connectionType,
      candidateType: netStats.candidateType,
      failureReason: transfer.failureReason || null,
      startedAt: transfer.startedAt ? new Date(transfer.startedAt).toISOString() : undefined,
      completedAt: transfer.completedAt ? new Date(transfer.completedAt).toISOString() : null,
    });
  }

  /**
   * Queues a File to one or multiple approved target peers.
   */
  async enqueueFilesForPeers(files, targetPeers) {
    const settings = this.getSettings?.() || {};
    const requestedChunkSize = settings.chunkSizeBytes || DEFAULT_CHUNK_SIZE;

    for (const file of files) {
      const safeName = sanitizeFilename(file.name);
      const transferGroupId = generateUuid();

      // Compute full-file SHA-256 once in background Web Worker (O(1) RAM)
      let hashingProgress = 0;
      const tempPreviewKeys = [];

      for (const peer of targetPeers) {
        const transferId = targetPeers.length === 1 ? transferGroupId : generateUuid();
        const storageKey = buildTransferStorageKey('out', transferId, peer.peerId);
        this.fileHandles.set(transferId, file);

        const peerEntry = this.peerManager.getPeerEntry(peer.peerId);
        const sctpMax = peerEntry?.pc?.sctp?.maxMessageSize || 65536;
        // Keep payload well below SCTP maxMessageSize minus 72B header
        const effectiveChunkSize = Math.min(requestedChunkSize, Math.max(16384, sctpMax - 1024));
        const totalChunks = Math.max(1, Math.ceil(file.size / effectiveChunkSize));

        const initialRecord = {
          storageKey,
          direction: 'out',
          transferId,
          roomId: this.roomId,
          fileName: safeName,
          fileSize: file.size,
          fileType: file.type || 'application/octet-stream',
          fileHash: '',
          chunkSize: effectiveChunkSize,
          totalChunks,
          chunksCompleted: 0,
          ackedCount: 0,
          bytesSent: 0,
          senderPeerId: this.selfPeerId,
          senderDevice: this.selfDeviceName,
          receiverPeerId: peer.peerId,
          receiverDevice: peer.deviceName,
          status: 'hashing',
          hashProgress: 0,
          progress: 0,
          speedBps: 0,
          averageSpeedBps: 0,
          etaSeconds: null,
          integrityVerified: false,
          resumedCount: 0,
          hasFileHandle: true,
          startedAt: Date.now(),
          completedAt: null,
          durationMs: 0,
          updatedAt: Date.now(),
        };
        this.outgoing.set(storageKey, initialRecord);
        tempPreviewKeys.push(storageKey);
      }
      this._notify();

      let fileHash;
      try {
        fileHash = await hashFileInWorker(file, (pct) => {
          if (pct !== hashingProgress) {
            hashingProgress = pct;
            for (const key of tempPreviewKeys) {
              const item = this.outgoing.get(key);
              if (item) {
                item.hashProgress = pct;
              }
            }
            this._notify();
          }
        });
      } catch (err) {
        for (const key of tempPreviewKeys) {
          const item = this.outgoing.get(key);
          if (item) {
            item.status = 'failed';
            item.failureReason = err.message;
          }
        }
        this._notify();
        continue;
      }

      for (const key of tempPreviewKeys) {
        const item = this.outgoing.get(key);
        if (!item) continue;
        item.fileHash = fileHash;
        item.hashProgress = 100;
        item.status = 'awaiting_accept';

        await saveTransferState(this._serializeForDb(item));

        const sent = this.peerManager.sendControl(item.receiverPeerId, ControlMessageType.FILE_OFFER, {
          transferId: item.transferId,
          roomId: item.roomId,
          fileName: item.fileName,
          fileSize: item.fileSize,
          fileType: item.fileType,
          fileHash: item.fileHash,
          chunkSize: item.chunkSize,
          totalChunks: item.totalChunks,
          senderPeerId: this.selfPeerId,
          senderDevice: this.selfDeviceName,
        });

        if (!sent) {
          item.status = 'interrupted';
          item.failureReason = 'Peer control channel is not open.';
          await saveTransferState(this._serializeForDb(item));
        }
      }
      this._notify();
    }
  }

  _serializeForDb(record) {
    const copy = { ...record };
    delete copy.downloadUrl; // Blob URLs are session-only
    delete copy.hasFileHandle;
    delete copy.speedBps;
    delete copy.etaSeconds;
    delete copy._sendingActive;
    delete copy._cancelRequested;
    delete copy._pauseRequested;
    return copy;
  }

  /**
   * Handles incoming JSON control messages from a peer's control DataChannel.
   */
  async handleControlMessage(remotePeerId, msg, peerEntry) {
    switch (msg.type) {
      case ControlMessageType.FILE_OFFER: {
        const storageKey = buildTransferStorageKey('in', msg.transferId, remotePeerId);
        // Check if we already have partially stored chunks for this exact transferId
        const { indices, totalBytes } = await getReceivedChunkIndices(storageKey);
        const safeName = sanitizeFilename(msg.fileName);

        const record = {
          storageKey,
          direction: 'in',
          transferId: msg.transferId,
          roomId: msg.roomId || this.roomId,
          fileName: safeName,
          fileSize: msg.fileSize,
          fileType: msg.fileType || 'application/octet-stream',
          fileHash: msg.fileHash,
          chunkSize: msg.chunkSize,
          totalChunks: msg.totalChunks,
          chunksCompleted: indices.length,
          bytesReceived: totalBytes,
          receivedSet: indices,
          senderPeerId: remotePeerId,
          senderDevice: peerEntry?.deviceName || msg.senderDevice || 'Sender',
          receiverPeerId: this.selfPeerId,
          receiverDevice: this.selfDeviceName,
          status: 'incoming_offer',
          progress: Math.round((indices.length / Math.max(1, msg.totalChunks)) * 100),
          speedBps: 0,
          averageSpeedBps: 0,
          integrityVerified: false,
          resumedCount: indices.length > 0 ? 1 : 0,
          startedAt: Date.now(),
          completedAt: null,
          durationMs: 0,
          updatedAt: Date.now(),
        };

        this.incoming.set(storageKey, record);
        await saveTransferState(this._serializeForDb(record));
        this._notify();
        break;
      }

      case ControlMessageType.FILE_ACCEPT: {
        const storageKey = buildTransferStorageKey('out', msg.transferId, remotePeerId);
        const item = this.outgoing.get(storageKey);
        if (!item) return;

        item.status = 'in_progress';
        item.startedAt = item.startedAt || Date.now();
        await saveTransferState(this._serializeForDb(item));
        this._emitMetadata(item);

        const missingRanges = Array.isArray(msg.missingRanges)
          ? msg.missingRanges
          : [[0, item.totalChunks - 1]];
        const chunksToSend = expandChunkRanges(missingRanges);
        this._notify();
        this._sendChunks(item, chunksToSend);
        break;
      }

      case ControlMessageType.FILE_REJECT: {
        const storageKey = buildTransferStorageKey('out', msg.transferId, remotePeerId);
        const item = this.outgoing.get(storageKey);
        if (!item) return;
        item.status = 'rejected';
        item.failureReason = 'Recipient declined the file transfer.';
        item.completedAt = Date.now();
        await saveTransferState(this._serializeForDb(item));
        this._emitMetadata(item);
        this._notify();
        break;
      }

      case ControlMessageType.CHUNK_ACK: {
        const storageKey = buildTransferStorageKey('out', msg.transferId, remotePeerId);
        const item = this.outgoing.get(storageKey);
        if (!item) return;
        item.chunksCompleted = Math.max(item.chunksCompleted || 0, msg.receivedCount || 0);
        item.ackedCount = item.chunksCompleted;
        item.progress = Math.min(
          100,
          Math.round((item.chunksCompleted / Math.max(1, item.totalChunks)) * 100)
        );
        this._notify();
        break;
      }

      case ControlMessageType.CHUNK_NACK: {
        const storageKey = buildTransferStorageKey('out', msg.transferId, remotePeerId);
        const item = this.outgoing.get(storageKey);
        if (!item || !this.fileHandles.has(item.transferId)) return;
        if (typeof msg.chunkIndex === 'number') {
          this._sendSingleChunk(item, msg.chunkIndex);
        }
        break;
      }

      case ControlMessageType.TRANSFER_PAUSE: {
        const inKey = buildTransferStorageKey('in', msg.transferId, remotePeerId);
        const outKey = buildTransferStorageKey('out', msg.transferId, remotePeerId);
        const target = this.incoming.get(inKey) || this.outgoing.get(outKey);
        if (target) {
          target._pauseRequested = true;
          target.status = 'paused';
          await saveTransferState(this._serializeForDb(target));
          this._notify();
        }
        break;
      }

      case ControlMessageType.TRANSFER_RESUME: {
        const outKey = buildTransferStorageKey('out', msg.transferId, remotePeerId);
        const outItem = this.outgoing.get(outKey);
        if (outItem && this.fileHandles.has(outItem.transferId)) {
          outItem._pauseRequested = false;
          outItem.status = 'in_progress';
          outItem.resumedCount = (outItem.resumedCount || 0) + 1;
          const chunks = Array.isArray(msg.missingRanges)
            ? expandChunkRanges(msg.missingRanges)
            : [];
          if (chunks.length > 0) {
            this._sendChunks(outItem, chunks);
          }
          this._notify();
        }
        break;
      }

      case ControlMessageType.TRANSFER_CANCEL: {
        const inKey = buildTransferStorageKey('in', msg.transferId, remotePeerId);
        const outKey = buildTransferStorageKey('out', msg.transferId, remotePeerId);
        const inItem = this.incoming.get(inKey);
        const outItem = this.outgoing.get(outKey);
        if (inItem) {
          inItem.status = 'cancelled';
          inItem.completedAt = Date.now();
          await deleteChunksForTransfer(inKey);
          await saveTransferState(this._serializeForDb(inItem));
        }
        if (outItem) {
          outItem._cancelRequested = true;
          outItem.status = 'cancelled';
          outItem.completedAt = Date.now();
          await saveTransferState(this._serializeForDb(outItem));
          this._emitMetadata(outItem);
        }
        this._notify();
        break;
      }

      case ControlMessageType.TRANSFER_COMPLETE_ACK: {
        const storageKey = buildTransferStorageKey('out', msg.transferId, remotePeerId);
        const item = this.outgoing.get(storageKey);
        if (!item) return;
        item.status = 'completed';
        item.chunksCompleted = item.totalChunks;
        item.progress = 100;
        item.integrityVerified = Boolean(msg.integrityVerified);
        item.completedAt = Date.now();
        item.durationMs = Math.max(1, item.completedAt - (item.startedAt || item.completedAt));
        item.averageSpeedBps = Math.round((item.fileSize / item.durationMs) * 1000);
        item.speedBps = 0;
        await saveTransferState(this._serializeForDb(item));
        this._emitMetadata(item);
        this._notify();
        break;
      }

      case ControlMessageType.TRANSFER_COMPLETE_ERROR: {
        const storageKey = buildTransferStorageKey('out', msg.transferId, remotePeerId);
        const item = this.outgoing.get(storageKey);
        if (!item) return;
        item.status = 'failed';
        item.failureReason = msg.reason || 'Receiver SHA-256 verification failed.';
        item.completedAt = Date.now();
        await saveTransferState(this._serializeForDb(item));
        this._emitMetadata(item);
        this._notify();
        break;
      }

      case ControlMessageType.RESUME_CHECK: {
        const storageKey = buildTransferStorageKey('in', msg.transferId, remotePeerId);
        const item = this.incoming.get(storageKey);
        if (!item || item.status === 'completed') {
          this.peerManager.sendControl(remotePeerId, ControlMessageType.RESUME_SYNC, {
            transferId: msg.transferId,
            canResume: false,
            alreadyCompleted: item?.status === 'completed',
          });
          return;
        }
        const { indices, totalBytes } = await getReceivedChunkIndices(storageKey);
        const missingRanges = computeMissingChunkRanges(item.totalChunks, indices);
        item.chunksCompleted = indices.length;
        item.bytesReceived = totalBytes;
        item.receivedSet = indices;
        item.status = 'in_progress';
        item.resumedCount = (item.resumedCount || 0) + 1;
        item.lastChunkTime = Date.now();
        item.lastWindowBytes = totalBytes;
        await saveTransferState(this._serializeForDb(item));

        this.peerManager.sendControl(remotePeerId, ControlMessageType.RESUME_SYNC, {
          transferId: msg.transferId,
          canResume: true,
          missingRanges,
          receivedCount: indices.length,
        });
        this._notify();
        break;
      }

      case ControlMessageType.RESUME_SYNC: {
        const storageKey = buildTransferStorageKey('out', msg.transferId, remotePeerId);
        const item = this.outgoing.get(storageKey);
        if (!item) return;

        if (msg.alreadyCompleted) {
          item.status = 'completed';
          item.progress = 100;
          item.integrityVerified = true;
          item.chunksCompleted = item.totalChunks;
          await saveTransferState(this._serializeForDb(item));
          this._notify();
          return;
        }

        if (!msg.canResume || !this.fileHandles.has(item.transferId)) {
          return;
        }

        item.status = 'in_progress';
        item._pauseRequested = false;
        item.resumedCount = (item.resumedCount || 0) + 1;
        item.chunksCompleted = msg.receivedCount || 0;
        item.progress = Math.round((item.chunksCompleted / Math.max(1, item.totalChunks)) * 100);
        await saveTransferState(this._serializeForDb(item));
        const missingChunks = expandChunkRanges(msg.missingRanges || []);
        this._notify();
        if (missingChunks.length > 0) {
          this._sendChunks(item, missingChunks);
        }
        break;
      }

      default:
        break;
    }
  }

  /**
   * Receiver accepts an incoming file offer (or resumes with missing IndexedDB chunks).
   */
  async acceptIncomingTransfer(storageKey) {
    const item = this.incoming.get(storageKey);
    if (!item) return;

    const { indices, totalBytes } = await getReceivedChunkIndices(storageKey);
    const missingRanges = computeMissingChunkRanges(item.totalChunks, indices);

    item.chunksCompleted = indices.length;
    item.bytesReceived = totalBytes;
    item.receivedSet = indices;
    item.status = 'in_progress';
    item.startedAt = item.startedAt || Date.now();
    item.lastWindowTime = Date.now();
    item.lastWindowBytes = totalBytes;
    await saveTransferState(this._serializeForDb(item));

    if (missingRanges.length === 0) {
      await this._finalizeIncomingTransfer(item);
      return;
    }

    this.peerManager.sendControl(item.senderPeerId, ControlMessageType.FILE_ACCEPT, {
      transferId: item.transferId,
      missingRanges,
      receivedCount: indices.length,
    });
    this._notify();
  }

  async rejectIncomingTransfer(storageKey) {
    const item = this.incoming.get(storageKey);
    if (!item) return;
    item.status = 'rejected';
    item.completedAt = Date.now();
    await deleteChunksForTransfer(storageKey);
    await saveTransferState(this._serializeForDb(item));
    this.peerManager.sendControl(item.senderPeerId, ControlMessageType.FILE_REJECT, {
      transferId: item.transferId,
    });
    this._notify();
  }

  /**
   * Handles incoming binary chunk frames on `netdrop-data`.
   */
  handleIncomingDataFrame(remotePeerId, arrayBuffer) {
    let decoded;
    try {
      decoded = decodeChunkFrame(arrayBuffer);
    } catch {
      return;
    }

    const storageKey = buildTransferStorageKey('in', decoded.transferId, remotePeerId);
    const item = this.incoming.get(storageKey);
    if (!item || item.status === 'cancelled' || item.status === 'rejected' || item.status === 'completed') {
      return;
    }

    // Serialize IndexedDB writes + verification per transfer to prevent finalization race
    const prevQueue = this.rxWriteQueues.get(storageKey) || Promise.resolve();
    const nextQueue = prevQueue.then(() =>
      this._processDecodedChunk(item, storageKey, decoded)
    );
    this.rxWriteQueues.set(storageKey, nextQueue);
  }

  async _processDecodedChunk(item, storageKey, decoded) {
    if (item.status === 'cancelled' || item.status === 'completed') return;

    const validChunk = await verifyChunkDigest(decoded.payloadBuffer, decoded.expectedDigest);
    if (!validChunk) {
      this.peerManager.sendControl(item.senderPeerId, ControlMessageType.CHUNK_NACK, {
        transferId: item.transferId,
        chunkIndex: decoded.chunkIndex,
      });
      return;
    }

    await saveChunkData(storageKey, decoded.chunkIndex, decoded.payloadBuffer);

    const receivedSet = new Set(item.receivedSet || []);
    if (!receivedSet.has(decoded.chunkIndex)) {
      receivedSet.add(decoded.chunkIndex);
      item.receivedSet = Array.from(receivedSet);
      item.chunksCompleted = receivedSet.size;
      item.bytesReceived = (item.bytesReceived || 0) + decoded.payloadBuffer.byteLength;
    }

    const now = Date.now();
    const windowElapsed = Math.max(1, now - (item.lastWindowTime || item.startedAt || now));
    if (windowElapsed >= 450 || item.chunksCompleted === item.totalChunks) {
      const deltaBytes = Math.max(0, item.bytesReceived - (item.lastWindowBytes || 0));
      item.speedBps = Math.round((deltaBytes / windowElapsed) * 1000);
      item.lastWindowTime = now;
      item.lastWindowBytes = item.bytesReceived;
      item.etaSeconds =
        item.speedBps > 0
          ? Math.ceil(Math.max(0, item.fileSize - item.bytesReceived) / item.speedBps)
          : null;
    }

    item.progress = Math.min(
      100,
      Math.round((item.chunksCompleted / Math.max(1, item.totalChunks)) * 100)
    );
    item.status = item.status === 'paused' ? 'paused' : 'in_progress';

    // Windowed ACK every 8 chunks or final chunk
    if (
      item.chunksCompleted % 8 === 0 ||
      item.chunksCompleted === item.totalChunks
    ) {
      await saveTransferState(this._serializeForDb(item));
      this.peerManager.sendControl(item.senderPeerId, ControlMessageType.CHUNK_ACK, {
        transferId: item.transferId,
        chunkIndex: decoded.chunkIndex,
        receivedCount: item.chunksCompleted,
      });
    }

    this._notify();

    if (item.chunksCompleted >= item.totalChunks) {
      await this._finalizeIncomingTransfer(item);
    }
  }

  async _finalizeIncomingTransfer(item) {
    if (item.status === 'verifying' || item.status === 'completed') return;
    item.status = 'verifying';
    this._notify();

    try {
      const buffers = await getOrderedChunkBuffers(item.storageKey, item.totalChunks);
      const computedHash = await hashOrderedBuffersInWorker(buffers);

      if (computedHash !== item.fileHash) {
        item.status = 'failed';
        item.integrityVerified = false;
        item.failureReason = `SHA-256 mismatch (expected ${item.fileHash.slice(0, 12)}..., got ${computedHash.slice(0, 12)}...)`;
        item.completedAt = Date.now();
        await saveTransferState(this._serializeForDb(item));
        this.peerManager.sendControl(item.senderPeerId, ControlMessageType.TRANSFER_COMPLETE_ERROR, {
          transferId: item.transferId,
          reason: item.failureReason,
        });
        this._emitMetadata(item);
        this._notify();
        return;
      }

      // Build downloadable Blob (never auto-opened or auto-executed)
      const blob = new Blob(buffers, { type: item.fileType || 'application/octet-stream' });
      item.downloadUrl = URL.createObjectURL(blob);
      item.integrityVerified = true;
      item.status = 'completed';
      item.progress = 100;
      item.completedAt = Date.now();
      item.durationMs = Math.max(1, item.completedAt - (item.startedAt || item.completedAt));
      item.averageSpeedBps = Math.round((item.fileSize / item.durationMs) * 1000);
      item.speedBps = 0;
      item.etaSeconds = 0;

      // Clear raw IndexedDB chunk cache now that verified Blob is assembled
      await deleteChunksForTransfer(item.storageKey);
      await saveTransferState(this._serializeForDb(item));

      this.peerManager.sendControl(item.senderPeerId, ControlMessageType.TRANSFER_COMPLETE_ACK, {
        transferId: item.transferId,
        integrityVerified: true,
        computedHash,
      });

      this._emitMetadata(item);
      this._notify();
    } catch (err) {
      item.status = 'failed';
      item.failureReason = err.message;
      item.completedAt = Date.now();
      await saveTransferState(this._serializeForDb(item));
      this._notify();
    }
  }

  async _waitForBackpressure(dc, item) {
    const settings = this.getSettings?.() || {};
    const highWaterMark = settings.highWaterMarkBytes || DEFAULT_HIGH_WATER_MARK;

    while (
      dc.readyState === 'open' &&
      dc.bufferedAmount >= highWaterMark &&
      !item._pauseRequested &&
      !item._cancelRequested
    ) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 60);
        const onLow = () => {
          clearTimeout(timer);
          dc.removeEventListener('bufferedamountlow', onLow);
          resolve();
        };
        dc.addEventListener('bufferedamountlow', onLow, { once: true });
      });
    }
  }

  async _sendSingleChunk(item, chunkIndex) {
    const file = this.fileHandles.get(item.transferId);
    const dc = this.peerManager.getDataChannel(item.receiverPeerId);
    if (!file || !dc || dc.readyState !== 'open') return false;

    const start = chunkIndex * item.chunkSize;
    const end = Math.min(start + item.chunkSize, file.size);
    const sliceBuffer = await file.slice(start, end).arrayBuffer();
    const digestBytes = await hashChunkBytes(sliceBuffer);
    const frame = encodeChunkFrame(item.transferId, chunkIndex, digestBytes, sliceBuffer);
    dc.send(frame);
    return sliceBuffer.byteLength;
  }

  async _sendChunks(item, chunkIndices) {
    if (item._sendingActive) return;
    item._sendingActive = true;
    item._pauseRequested = false;
    item._cancelRequested = false;

    const file = this.fileHandles.get(item.transferId);
    if (!file) {
      item._sendingActive = false;
      item.status = 'interrupted';
      item.hasFileHandle = false;
      item.failureReason = 'Original file reference lost. Reselect the file to resume.';
      await saveTransferState(this._serializeForDb(item));
      this._notify();
      return;
    }

    let windowStart = Date.now();
    let windowBytes = 0;

    try {
      for (const chunkIndex of chunkIndices) {
        if (item._cancelRequested) break;

        if (item._pauseRequested) {
          item.status = 'paused';
          await saveTransferState(this._serializeForDb(item));
          this._notify();
          return;
        }

        const dc = this.peerManager.getDataChannel(item.receiverPeerId);
        if (!dc || dc.readyState !== 'open') {
          item.status = 'interrupted';
          item.failureReason = 'WebRTC DataChannel disconnected during transfer.';
          await saveTransferState(this._serializeForDb(item));
          this._emitMetadata(item);
          this._notify();
          return;
        }

        await this._waitForBackpressure(dc, item);

        if (item._cancelRequested || item._pauseRequested || dc.readyState !== 'open') {
          if (item._pauseRequested) {
            item.status = 'paused';
            await saveTransferState(this._serializeForDb(item));
            this._notify();
          } else if (!item._cancelRequested && dc.readyState !== 'open') {
            item.status = 'interrupted';
            item.failureReason = 'WebRTC DataChannel closed before completion.';
            await saveTransferState(this._serializeForDb(item));
            this._emitMetadata(item);
            this._notify();
          }
          return;
        }

        const bytesWritten = await this._sendSingleChunk(item, chunkIndex);
        if (bytesWritten === false) {
          item.status = 'interrupted';
          await saveTransferState(this._serializeForDb(item));
          this._notify();
          return;
        }

        item.bytesSent = Math.min(item.fileSize, (item.bytesSent || 0) + bytesWritten);
        windowBytes += bytesWritten;

        const elapsed = Date.now() - windowStart;
        if (elapsed >= 450) {
          item.speedBps = Math.round((windowBytes / elapsed) * 1000);
          item.etaSeconds =
            item.speedBps > 0
              ? Math.ceil(Math.max(0, item.fileSize - item.bytesSent) / item.speedBps)
              : null;
          windowStart = Date.now();
          windowBytes = 0;
          this._notify();
        }
      }

      if (!item._cancelRequested && !item._pauseRequested) {
        item.speedBps = 0;
        item.etaSeconds = 0;
        if (item.status !== 'completed') {
          item.status = 'awaiting_verification';
        }
        await saveTransferState(this._serializeForDb(item));
        this._notify();
      }
    } catch (err) {
      item.status = 'interrupted';
      item.failureReason = err.message;
      await saveTransferState(this._serializeForDb(item));
      this._emitMetadata(item);
      this._notify();
    } finally {
      item._sendingActive = false;
    }
  }

  async pauseTransfer(storageKey) {
    const outItem = this.outgoing.get(storageKey);
    if (outItem && outItem.status === 'in_progress') {
      outItem._pauseRequested = true;
      outItem.status = 'paused';
      await saveTransferState(this._serializeForDb(outItem));
      this.peerManager.sendControl(outItem.receiverPeerId, ControlMessageType.TRANSFER_PAUSE, {
        transferId: outItem.transferId,
      });
      this._notify();
      return;
    }

    const inItem = this.incoming.get(storageKey);
    if (inItem && inItem.status === 'in_progress') {
      inItem._pauseRequested = true;
      inItem.status = 'paused';
      await saveTransferState(this._serializeForDb(inItem));
      this.peerManager.sendControl(inItem.senderPeerId, ControlMessageType.TRANSFER_PAUSE, {
        transferId: inItem.transferId,
      });
      this._notify();
    }
  }

  async resumeTransfer(storageKey) {
    const outItem = this.outgoing.get(storageKey);
    if (outItem) {
      if (!this.fileHandles.has(outItem.transferId)) {
        throw new Error('RESELECT_REQUIRED');
      }
      outItem._pauseRequested = false;
      this.peerManager.sendControl(outItem.receiverPeerId, ControlMessageType.RESUME_CHECK, {
        transferId: outItem.transferId,
      });
      return;
    }

    const inItem = this.incoming.get(storageKey);
    if (inItem) {
      const { indices } = await getReceivedChunkIndices(storageKey);
      const missingRanges = computeMissingChunkRanges(inItem.totalChunks, indices);
      inItem.status = 'in_progress';
      inItem._pauseRequested = false;
      inItem.resumedCount = (inItem.resumedCount || 0) + 1;
      await saveTransferState(this._serializeForDb(inItem));
      this.peerManager.sendControl(inItem.senderPeerId, ControlMessageType.TRANSFER_RESUME, {
        transferId: inItem.transferId,
        missingRanges,
      });
      this._notify();
    }
  }

  /**
   * Reattaches a reselected File to an interrupted outgoing transfer after verifying exact SHA-256 match.
   */
  async reselectFileAndResume(storageKey, file, onHashProgress) {
    const item = this.outgoing.get(storageKey);
    if (!item) throw new Error('Transfer record not found.');

    if (file.size !== item.fileSize) {
      throw new Error(
        `File size mismatch: expected ${item.fileSize} bytes, got ${file.size} bytes.`
      );
    }

    const computedHash = await hashFileInWorker(file, onHashProgress);
    if (computedHash !== item.fileHash) {
      throw new Error(
        `SHA-256 hash mismatch! Selected file does not match original "${item.fileName}".`
      );
    }

    this.fileHandles.set(item.transferId, file);
    item.hasFileHandle = true;
    item.failureReason = null;
    item._pauseRequested = false;

    const sent = this.peerManager.sendControl(item.receiverPeerId, ControlMessageType.RESUME_CHECK, {
      transferId: item.transferId,
    });
    if (!sent) {
      item.status = 'ready_to_resume';
      await saveTransferState(this._serializeForDb(item));
      this._notify();
      throw new Error('SHA-256 verified! Waiting for peer DataChannel to reconnect before resuming.');
    }

    await saveTransferState(this._serializeForDb(item));
    this._notify();
  }

  async cancelTransfer(storageKey) {
    const outItem = this.outgoing.get(storageKey);
    if (outItem) {
      outItem._cancelRequested = true;
      outItem.status = 'cancelled';
      outItem.completedAt = Date.now();
      this.peerManager.sendControl(outItem.receiverPeerId, ControlMessageType.TRANSFER_CANCEL, {
        transferId: outItem.transferId,
      });
      await saveTransferState(this._serializeForDb(outItem));
      this._emitMetadata(outItem);
      this._notify();
      return;
    }

    const inItem = this.incoming.get(storageKey);
    if (inItem) {
      inItem.status = 'cancelled';
      inItem.completedAt = Date.now();
      await deleteChunksForTransfer(storageKey);
      this.peerManager.sendControl(inItem.senderPeerId, ControlMessageType.TRANSFER_CANCEL, {
        transferId: inItem.transferId,
      });
      await saveTransferState(this._serializeForDb(inItem));
      this._notify();
    }
  }

  async removeTransferRecord(storageKey) {
    const outItem = this.outgoing.get(storageKey);
    if (outItem) {
      this.outgoing.delete(storageKey);
    }
    const inItem = this.incoming.get(storageKey);
    if (inItem?.downloadUrl) {
      URL.revokeObjectURL(inItem.downloadUrl);
    }
    this.incoming.delete(storageKey);
    await deleteStoredTransfer(storageKey);
    this._notify();
  }

  async markPeerTransfersInterrupted(remotePeerId, reason = 'Peer connection interrupted') {
    let changed = false;
    for (const item of this.outgoing.values()) {
      if (
        item.receiverPeerId === remotePeerId &&
        ['in_progress', 'awaiting_accept', 'awaiting_verification'].includes(item.status)
      ) {
        item.status = 'interrupted';
        item.speedBps = 0;
        item.failureReason = reason;
        await saveTransferState(this._serializeForDb(item));
        this._emitMetadata(item);
        changed = true;
      }
    }
    for (const item of this.incoming.values()) {
      if (item.senderPeerId === remotePeerId && item.status === 'in_progress') {
        item.status = 'interrupted';
        item.speedBps = 0;
        item.failureReason = reason;
        await saveTransferState(this._serializeForDb(item));
        changed = true;
      }
    }
    if (changed) this._notify();
  }

  /**
   * Automatically checks if any interrupted transfers can resume once a peer DataChannel reopens.
   */
  async checkAutoResumeForPeer(remotePeerId) {
    for (const item of this.outgoing.values()) {
      if (
        item.receiverPeerId === remotePeerId &&
        ['interrupted', 'ready_to_resume'].includes(item.status) &&
        this.fileHandles.has(item.transferId)
      ) {
        this.peerManager.sendControl(remotePeerId, ControlMessageType.RESUME_CHECK, {
          transferId: item.transferId,
        });
      }
    }
  }
}
