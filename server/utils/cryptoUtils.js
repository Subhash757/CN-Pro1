import crypto from 'node:crypto';

const ROOM_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomGroup(length) {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += ROOM_ALPHABET[crypto.randomInt(0, ROOM_ALPHABET.length)];
  }
  return out;
}

export function generateRoomId() {
  return `ND-${randomGroup(4)}-${randomGroup(4)}`;
}

export function generateSecureToken(numBytes = 24) {
  return crypto.randomBytes(numBytes).toString('base64url');
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function hashPasscode(passcode, roomId) {
  return sha256Hex(`${roomId.toUpperCase()}:${passcode}`);
}

export function timingSafeHashMatch(rawInput, expectedHash) {
  if (!rawInput || !expectedHash || typeof rawInput !== 'string') {
    return false;
  }
  const actualHash = sha256Hex(rawInput);
  const actualBuf = Buffer.from(actualHash, 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function timingSafeEqualHex(hashA, hashB) {
  if (!hashA || !hashB) return false;
  const bufA = Buffer.from(hashA, 'hex');
  const bufB = Buffer.from(hashB, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
