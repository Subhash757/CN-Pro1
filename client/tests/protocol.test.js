import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { IncrementalSha256, sha256HexSync } from '../src/utils/sha256Pure.js';
import {
  encodeChunkFrame,
  decodeChunkFrame,
  CHUNK_HEADER_SIZE,
} from '../src/webrtc/DataChannelProtocol.js';
import { sanitizeFilename, validateSelectedFile } from '../src/utils/fileValidation.js';
import { parseInvitePayload, buildRoomInviteUrl } from '../src/utils/urlHelpers.js';
import { generateUuid } from '../src/utils/uuid.js';

test('IncrementalSha256 matches Node crypto SHA-256 across edge cases', () => {
  const vectors = [
    new Uint8Array(0),
    new TextEncoder().encode('abc'),
    new TextEncoder().encode('NetDrop WebRTC Computer Networks Project 2026'),
    crypto.randomBytes(64), // exact single block
    crypto.randomBytes(55), // padding boundary
    crypto.randomBytes(56), // padding spill boundary
    crypto.randomBytes(65536 + 137), // multi-block + remainder
  ];

  for (const buf of vectors) {
    const expected = crypto.createHash('sha256').update(buf).digest('hex');
    const actual = sha256HexSync(buf);
    assert.equal(actual, expected);
  }

  // Incremental multi-slice streaming matches one-shot hash
  const big = crypto.randomBytes(150000);
  const expectedBig = crypto.createHash('sha256').update(big).digest('hex');
  const hasher = new IncrementalSha256();
  for (let offset = 0; offset < big.length; offset += 1000) {
    hasher.update(big.subarray(offset, Math.min(offset + 1000, big.length)));
  }
  assert.equal(hasher.digestHex(), expectedBig);
});

test('Binary DataChannel chunk framing roundtrips transferId, chunkIndex, SHA-256 digest & payload', () => {
  const transferId = crypto.randomUUID();
  const chunkIndex = 42;
  const payload = crypto.randomBytes(16384);
  const digest = crypto.createHash('sha256').update(payload).digest();

  const frame = encodeChunkFrame(
    transferId,
    chunkIndex,
    new Uint8Array(digest),
    payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength)
  );
  assert.equal(frame.byteLength, CHUNK_HEADER_SIZE + payload.byteLength);

  const decoded = decodeChunkFrame(frame);
  assert.equal(decoded.transferId, transferId);
  assert.equal(decoded.chunkIndex, chunkIndex);
  assert.deepEqual(Buffer.from(decoded.expectedDigest), digest);
  assert.deepEqual(Buffer.from(decoded.payloadBuffer), payload);
});

test('File validation blocks unsafe extensions and sanitizes paths', () => {
  assert.equal(sanitizeFilename('../../evil\\malware.pdf'), 'malware.pdf');

  const exeRes = validateSelectedFile(
    { name: 'setup.exe', size: 1024, type: 'application/x-msdownload' },
    { maxFileSizeMB: 500, blockExecutables: true }
  );
  assert.equal(exeRes.valid, false);

  const pdfRes = validateSelectedFile(
    { name: 'cn_assignment.pdf', size: 102400, type: 'application/pdf' },
    { maxFileSizeMB: 500, blockExecutables: true }
  );
  assert.equal(pdfRes.valid, true);
});

test('Invite URL builder and QR payload parser roundtrip cleanly', () => {
  const url = buildRoomInviteUrl('ND-7K9M-2P4Q', 'tok_secret_123456', 'https://192.168.1.10:5173');
  const parsed = parseInvitePayload(url);
  assert.deepEqual(parsed, {
    roomId: 'ND-7K9M-2P4Q',
    roomToken: 'tok_secret_123456',
  });
});

test('generateUuid generates valid v4 UUIDs even without crypto.randomUUID', () => {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const id1 = generateUuid();
  assert.match(id1, uuidRegex);

  const origRandomUuid = globalThis.crypto.randomUUID;
  try {
    Object.defineProperty(globalThis.crypto, 'randomUUID', {
      value: undefined,
      configurable: true,
    });
    const fallbackId = generateUuid();
    assert.match(fallbackId, uuidRegex);
    assert.notEqual(fallbackId, id1);
  } finally {
    Object.defineProperty(globalThis.crypto, 'randomUUID', {
      value: origRandomUuid,
      configurable: true,
    });
  }
});
