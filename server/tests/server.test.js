import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { io as ioc } from 'socket.io-client';

import { createApp, attachSocketIO, createHttpOrHttpsServer } from '../server.js';
import { connectDatabase } from '../config/db.js';
import { Room } from '../models/Room.js';
import { Transfer } from '../models/Transfer.js';
import { DeviceSession } from '../models/DeviceSession.js';
import { sanitizeFilename } from '../utils/sanitize.js';
import { sha256Hex, timingSafeHashMatch } from '../utils/cryptoUtils.js';

const TEST_DB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/netdrop_test';

test('Security utilities: filename sanitization and timing-safe hash check', () => {
  assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFilename('C:\\Users\\test\\..\\secret<file>.txt'), 'secret_file_.txt');
  assert.equal(sanitizeFilename('...'), 'unnamed_file');

  const secret = 'tok_abc123_random_entropy';
  const digest = sha256Hex(secret);
  assert.equal(timingSafeHashMatch(secret, digest), true);
  assert.equal(timingSafeHashMatch('wrong_token', digest), false);
});

test('Integration: Room creation, token security, approval signaling, 64KB file-upload block & analytics', async (t) => {
  let dbConnected = false;
  try {
    await connectDatabase(TEST_DB_URI);
    dbConnected = true;
  } catch (err) {
    t.skip(`MongoDB not reachable in current execution mode (${err.message})`);
    return;
  }

  await Promise.all([
    Room.deleteMany({}),
    Transfer.deleteMany({}),
    DeviceSession.deleteMany({}),
  ]);

  const app = createApp();
  const { server } = createHttpOrHttpsServer(app);
  const io = attachSocketIO(server, app);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Create room
    const createRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomName: 'CN Lab Room',
        ownerPeerId: 'peer_owner_001',
        ownerDeviceName: 'Host Laptop',
        maxParticipants: 4,
        expiresInMinutes: 30,
        requireApproval: true,
        passcode: 'lab2026',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.match(created.room.roomId, /^ND-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    assert.ok(created.roomToken.length >= 24);
    assert.ok(created.ownerSecret.length >= 24);

    // 2. Verify MongoDB stored only hashed secrets, not plaintext
    const rawDoc = await Room.findOne({ roomId: created.room.roomId }).select(
      '+tokenHash +ownerSecretHash +passcodeHash'
    );
    assert.notEqual(rawDoc.tokenHash, created.roomToken);
    assert.equal(rawDoc.tokenHash, sha256Hex(created.roomToken));

    // 3. Unauthorized join attempts fail (Test 8)
    const badTokenRes = await fetch(`${baseUrl}/api/rooms/${created.room.roomId}/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomToken: 'invalid_token_1234567890', passcode: 'lab2026' }),
    });
    assert.equal(badTokenRes.status, 403);

    const badPassRes = await fetch(`${baseUrl}/api/rooms/${created.room.roomId}/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomToken: created.roomToken, passcode: 'wrongpass' }),
    });
    assert.equal(badPassRes.status, 403);

    // 4. Server rejects large file payload (> 64 KB) on REST API
    const hugePayloadRes = await fetch(`${baseUrl}/api/transfers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filler: 'A'.repeat(80 * 1024) }),
    });
    assert.equal(hugePayloadRes.status, 413);

    // 5. Socket.IO Signaling: Host connects, Guest requests join, Host approves, WebRTC offer relays ONLY after approval
    const ownerSocket = ioc(baseUrl, { transports: ['websocket'] });
    const guestSocket = ioc(baseUrl, { transports: ['websocket'] });

    await Promise.all([
      new Promise((res) => ownerSocket.on('connect', res)),
      new Promise((res) => guestSocket.on('connect', res)),
    ]);

    const ownerJoinedPromise = new Promise((res) => ownerSocket.once('room:joined', res));
    ownerSocket.emit('room:host-join', {
      roomId: created.room.roomId,
      ownerSecret: created.ownerSecret,
      peerId: 'peer_owner_001',
      deviceName: 'Host Laptop',
    });
    const ownerJoined = await ownerJoinedPromise;
    assert.equal(ownerJoined.role, 'owner');

    const approvalPromptPromise = new Promise((res) =>
      ownerSocket.once('room:approval-required', res)
    );
    const waitingPromise = new Promise((res) =>
      guestSocket.once('room:waiting-approval', res)
    );

    guestSocket.emit('room:request-join', {
      roomId: created.room.roomId,
      roomToken: created.roomToken,
      passcode: 'lab2026',
      peerId: 'peer_guest_002',
      deviceName: 'Guest Phone',
    });

    const [waiting, prompt] = await Promise.all([waitingPromise, approvalPromptPromise]);
    assert.equal(waiting.roomId, created.room.roomId);
    assert.equal(prompt.request.peerId, 'peer_guest_002');

    const guestJoinedPromise = new Promise((res) => guestSocket.once('room:joined', res));
    ownerSocket.emit('room:approval-decision', {
      roomId: created.room.roomId,
      requestId: prompt.request.requestId,
      approved: true,
    });
    const guestJoined = await guestJoinedPromise;
    assert.equal(guestJoined.peers.length, 1);
    assert.equal(guestJoined.peers[0].peerId, 'peer_owner_001');

    // Relay SDP offer from guest to owner
    const offerArrivedPromise = new Promise((res) => ownerSocket.once('webrtc:offer', res));
    guestSocket.emit('webrtc:offer', {
      roomId: created.room.roomId,
      targetPeerId: 'peer_owner_001',
      sdp: { type: 'offer', sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\n' },
    });
    const relayedOffer = await offerArrivedPromise;
    assert.equal(relayedOffer.fromPeerId, 'peer_guest_002');

    ownerSocket.disconnect();
    guestSocket.disconnect();

    // 6. Record transfer metadata & query analytics
    const fakeHash = crypto.createHash('sha256').update('sample-payload').digest('hex');
    const transferRes = await fetch(`${baseUrl}/api/transfers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transferId: crypto.randomUUID(),
        roomId: created.room.roomId,
        fileName: '../../report.pdf',
        fileSize: 1048576,
        fileType: 'application/pdf',
        fileHash: fakeHash,
        chunkSize: 65536,
        totalChunks: 16,
        chunksCompleted: 16,
        senderPeerId: 'peer_owner_001',
        senderDevice: 'Host Laptop',
        receiverPeerId: 'peer_guest_002',
        receiverDevice: 'Guest Phone',
        status: 'completed',
        integrityVerified: true,
        durationMs: 500,
        averageSpeedBps: 2097152,
        connectionType: 'direct_p2p',
        candidateType: 'host',
      }),
    });
    assert.equal(transferRes.status, 201);
    const recorded = await transferRes.json();
    assert.equal(recorded.transfer.fileName, 'report.pdf');

    const analyticsRes = await fetch(`${baseUrl}/api/analytics?days=7`);
    assert.equal(analyticsRes.status, 200);
    const analytics = await analyticsRes.json();
    assert.equal(analytics.summary.completedFiles, 1);
    assert.equal(analytics.summary.totalBytesCompleted, 1048576);
  } finally {
    io.close();
    server.close();
    if (dbConnected) {
      await mongoose.disconnect();
    }
  }
});
