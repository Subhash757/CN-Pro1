export const CONTROL_CHANNEL_LABEL = 'netdrop-control';
export const DATA_CHANNEL_LABEL = 'netdrop-data';

export const HEADER_TRANSFER_ID_BYTES = 36;
export const HEADER_CHUNK_INDEX_BYTES = 4;
export const HEADER_CHUNK_HASH_BYTES = 32;
export const CHUNK_HEADER_SIZE =
  HEADER_TRANSFER_ID_BYTES + HEADER_CHUNK_INDEX_BYTES + HEADER_CHUNK_HASH_BYTES; // 72 bytes

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const ControlMessageType = {
  FILE_OFFER: 'FILE_OFFER',
  FILE_ACCEPT: 'FILE_ACCEPT',
  FILE_REJECT: 'FILE_REJECT',
  CHUNK_ACK: 'CHUNK_ACK',
  CHUNK_NACK: 'CHUNK_NACK',
  TRANSFER_PAUSE: 'TRANSFER_PAUSE',
  TRANSFER_RESUME: 'TRANSFER_RESUME',
  TRANSFER_CANCEL: 'TRANSFER_CANCEL',
  TRANSFER_COMPLETE_ACK: 'TRANSFER_COMPLETE_ACK',
  TRANSFER_COMPLETE_ERROR: 'TRANSFER_COMPLETE_ERROR',
  RESUME_CHECK: 'RESUME_CHECK',
  RESUME_SYNC: 'RESUME_SYNC',
  CHAT_MESSAGE: 'CHAT_MESSAGE',
  PING: 'PING',
  PONG: 'PONG',
};

/**
 * Packs a binary DataChannel frame:
 * [0..35]  36-byte ASCII transferId (UUID)
 * [36..39] Uint32 big-endian chunkIndex
 * [40..71] 32-byte raw SHA-256 digest of chunk payload
 * [72..]   Raw file slice bytes
 */
export function encodeChunkFrame(transferId, chunkIndex, chunkDigestBytes, payloadBuffer) {
  const idBytes = textEncoder.encode(transferId.slice(0, HEADER_TRANSFER_ID_BYTES).padEnd(36, ' '));
  const payloadBytes = new Uint8Array(payloadBuffer);
  const frame = new Uint8Array(CHUNK_HEADER_SIZE + payloadBytes.byteLength);

  frame.set(idBytes, 0);
  const view = new DataView(frame.buffer);
  view.setUint32(HEADER_TRANSFER_ID_BYTES, chunkIndex, false);
  frame.set(chunkDigestBytes.subarray(0, HEADER_CHUNK_HASH_BYTES), 40);
  frame.set(payloadBytes, CHUNK_HEADER_SIZE);

  return frame.buffer;
}

export function decodeChunkFrame(arrayBuffer) {
  if (!(arrayBuffer instanceof ArrayBuffer) || arrayBuffer.byteLength < CHUNK_HEADER_SIZE) {
    throw new Error('Malformed binary DataChannel frame');
  }
  const view = new DataView(arrayBuffer);
  const transferId = textDecoder
    .decode(new Uint8Array(arrayBuffer, 0, HEADER_TRANSFER_ID_BYTES))
    .trim();
  const chunkIndex = view.getUint32(HEADER_TRANSFER_ID_BYTES, false);
  const expectedDigest = new Uint8Array(arrayBuffer, 40, HEADER_CHUNK_HASH_BYTES);
  const payloadBuffer = arrayBuffer.slice(CHUNK_HEADER_SIZE);

  return {
    transferId,
    chunkIndex,
    expectedDigest,
    payloadBuffer,
  };
}

export function encodeControlMessage(type, payload = {}) {
  return JSON.stringify({
    type,
    ts: Date.now(),
    ...payload,
  });
}

export function decodeControlMessage(raw) {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.type !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}
