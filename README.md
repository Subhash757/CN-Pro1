# NetDrop — Secure Peer-to-Peer File Sharing & Communication Platform

**NetDrop** is a full-stack Computer Networks web application enabling direct browser-to-browser file sharing and real-time messaging using **WebRTC DataChannels**, **Socket.IO signaling**, **MongoDB metadata storage**, **Web Worker SHA-256 verification**, and **IndexedDB chunk persistence**.

---

## 1. System Architecture

NetDrop enforces strict separation between the **Control Plane (Signaling)** and the **Data Plane (Peer-to-Peer Transfer)**:

```
┌─────────────────────┐        HTTPS / WebSocket (SDP + ICE)        ┌────────────────────────┐
│   Peer A Browser    │◄───────────────────────────────────────────►│  Node.js + Express +   │
│  React + WebRTC +   │                                             │  Socket.IO Signaling   │
│  IndexedDB + Worker │◄───────┐                            ┌──────►│  (64 KB payload cap)   │
└──────────┬──────────┘        │  DTLS/SCTP DataChannels    │       └───────────┬────────────┘
           │                   │  (64 KB Chunks + Chat)     │                   │ Metadata Only
           │                   ▼                            ▼                   ▼
           │          ┌──────────────────────────────────────────┐     ┌────────────────────┐
           └─────────►│       Direct Peer-to-Peer Mesh           │     │      MongoDB       │
                      │   (STUN NAT Traversal / Optional TURN)   │     │ Rooms & Transfers  │
                      └──────────────────────────────────────────┘     └────────────────────┘
```

### Architectural Guarantees
- **Zero Centralized File Storage:** Neither Express, Socket.IO, nor MongoDB ever receives, relays, or persists file contents. Express enforces a `64kb` JSON limit and Socket.IO enforces `maxHttpBufferSize: 64 * 1024`.
- **Signaling vs. P2P Transport:** Socket.IO strictly handles room admission, owner approval, SDP Offer/Answer exchange, and ICE candidate trickling. Once ICE completes, file bytes and chat messages travel directly over DTLS-encrypted SCTP DataChannels.
- **Optional TURN Relay Role:** When symmetric NATs or enterprise firewalls block direct UDP/TCP P2P paths, a configured TURN server relays **DTLS-encrypted transport packets** without ever decrypting or storing file contents.

---

## 2. Folder Structure

```
NetDrop/
├── client/
│   ├── public/favicon.svg
│   ├── index.html
│   ├── package.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── vite.config.js
│   ├── .env.example
│   ├── tests/protocol.test.js
│   └── src/
│       ├── assets/logo.svg
│       ├── components/
│       │   ├── common/          (ConfirmDialog, EmptyState, MetricCard, StatusBadge, ToastContainer)
│       │   ├── qr/              (QRCodeDisplay)
│       │   └── webrtc/          (ApprovalQueuePanel, MeshTopologyDiagram)
│       ├── context/NetDropContext.jsx
│       ├── layouts/MainLayout.jsx
│       ├── pages/               (12 full pages: Landing, Dashboard, CreateRoom, JoinRoom,
│       │                         QRScanner, DeviceConnection, FileTransfer, LiveChat,
│       │                         TransferHistory, Analytics, Settings, AboutProject)
│       ├── services/            (api.js, indexedDb.js, socket.js)
│       ├── styles/index.css
│       ├── utils/               (fileValidation.js, formatters.js, sha256Pure.js, urlHelpers.js)
│       ├── webrtc/              (DataChannelProtocol.js, FileTransferEngine.js, PeerManager.js, hashWorkerClient.js)
│       ├── workers/sha256.worker.js
│       ├── App.jsx
│       └── main.jsx
├── server/
│   ├── config/                  (db.js, env.js)
│   ├── controllers/             (roomController.js, transferController.js, analyticsController.js, settingsController.js)
│   ├── middleware/              (errorHandler.js, rateLimiter.js, validateRequest.js)
│   ├── models/                  (Room.js, DeviceSession.js, Transfer.js, Settings.js)
│   ├── routes/                  (roomRoutes.js, transferRoutes.js, analyticsRoutes.js, settingsRoutes.js, healthRoutes.js)
│   ├── sockets/signalingHandler.js
│   ├── tests/server.test.js
│   ├── utils/                   (cryptoUtils.js, sanitize.js, validators.js)
│   ├── server.js
│   ├── package.json
│   └── .env.example
├── package.json
└── README.md
```

---

## 3. Database Schema (MongoDB / Mongoose)

1. **`rooms` (`Room`)**:
   - `roomId` (Unique `ND-XXXX-XXXX`), `roomName`, `tokenHash` (SHA-256 of 192-bit token), `ownerSecretHash`, `passcodeHash`, `hasPasscode`, `ownerPeerId`, `ownerDeviceName`, `maxParticipants` (2–4), `requireApproval`, `maxFileSizeMB`, `allowBroadcast`, `status` (`active | closed | expired`), `activeParticipantCount`, `expiresAt`.
2. **`devicesessions` (`DeviceSession`)**:
   - `roomId`, `peerId` (unique compound index `{roomId, peerId}`), `socketId`, `deviceName`, `role` (`owner | participant`), `approvalStatus` (`pending | approved | rejected | left | kicked`), `isOnline`, `connectedAt`, `disconnectedAt`.
3. **`transfers` (`Transfer`)** *(Metadata Only)*:
   - `transferId`, `roomId`, `fileName` (sanitized), `fileSize`, `fileType`, `fileHash` (64-hex SHA-256), `chunkSize`, `totalChunks`, `chunksCompleted`, `senderPeerId`, `senderDevice`, `receiverPeerId`, `receiverDevice`, `status`, `integrityVerified`, `resumedCount`, `durationMs`, `averageSpeedBps`, `connectionType` (`direct_p2p | turn_relay | unknown`), `candidateType` (`host | srflx | prflx | relay | unknown`), `startedAt`, `completedAt`.
4. **`settings` (`Settings`)**:
   - `profileKey`, `defaultDeviceName`, `publicBaseUrl`, `iceServers`, `iceTransportPolicy` (`all | relay`), `chunkSizeBytes`, `highWaterMarkBytes`, `maxFileSizeMB`, `blockExecutables`, `requireApprovalDefault`, `defaultRoomExpiryMinutes`.

---

## 4. API & Signaling Documentation

### REST API Endpoints
| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Server uptime, MongoDB state, active signaling room count |
| `POST` | `/api/rooms` | Rate-limited room creation; returns `roomToken` & `ownerSecret` once |
| `GET` | `/api/rooms/:roomId` | Returns sanitized public room metadata |
| `POST` | `/api/rooms/:roomId/validate` | Rate-limited token/passcode/capacity/expiry verification |
| `POST` | `/api/rooms/:roomId/close` | Owner-authenticated room termination |
| `GET` | `/api/transfers` | Searchable, filterable transfer metadata history |
| `POST` | `/api/transfers` | Upserts strict-validated transfer metadata (rejects >64 KB or extra payload keys) |
| `DELETE` | `/api/transfers/:id` | Delete a single metadata record |
| `DELETE` | `/api/transfers` | Clear all history metadata |
| `GET` | `/api/analytics?days=14` | MongoDB aggregations for KPIs, daily activity, status & path charts |
| `GET` / `PUT` | `/api/settings` | Fetch or update persistent WebRTC ICE, chunking, and security settings |

### Socket.IO Signaling Events
- **Room Lifecycle:** `room:host-join`, `room:request-join`, `room:waiting-approval`, `room:approval-required`, `room:approval-decision`, `room:joined`, `room:peer-joined`, `room:peer-left`, `room:join-rejected`, `room:kick-peer`, `room:kicked`, `room:leave`, `room:close`, `room:closed`.
- **WebRTC Signaling:** `webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate` (verified to route strictly between approved participants in the same active room).

---

## 5. Computer Networks Concepts Demonstrated

1. **Peer-to-Peer vs. Client-Server Architecture:** Server acts solely as a rendezvous/signaling coordinator; data transfer scales peer-to-peer.
2. **IP Addressing & NAT Traversal (ICE / STUN / TURN):** Gathers local `host` candidates, public `srflx` bindings via STUN, and fallback `relay` candidates via TURN.
3. **TCP/IP & Browser Transport Reality:** Signaling uses HTTP/WebSocket over TCP; `RTCDataChannel` runs **SCTP over DTLS over UDP** (or TCP/TLS when relayed), managed by the browser sandbox rather than raw OS sockets.
4. **Application-Layer Fragmentation:** Splits arbitrary files into 64 KB chunks wrapped in a **72-byte binary frame header** (`36B UUID + 4B uint32 index + 32B SHA-256`).
5. **Flow Control & Backpressure:** Monitors `dataChannel.bufferedAmount` against a configurable high-water mark (default 1 MB) and yields on `bufferedamountlow` (256 KB threshold).
6. **Windowed ACKs & Crash-Safe Resume:** Receiver verifies per-chunk SHA-256, commits chunks to IndexedDB, sends batched `CHUNK_ACK`s (or `CHUNK_NACK` on corruption), and exchanges missing chunk index ranges on reconnect. If the sender reloaded, NetDrop requires reselecting the source file and confirms its SHA-256 matches before transmitting missing chunks.
7. **RTT & Throughput Telemetry:** Combines `RTCPeerConnection.getStats()` (`candidate-pair`, `currentRoundTripTime`, `bytesSent`/`bytesReceived`) with application-layer `PING`/`PONG` measurements.
8. **Mesh Scaling Limits:** Full mesh creates `N(N-1)/2` connections (6 peer links for 4 peers), so rooms cap at 4 devices to protect client upload bandwidth.

---

## 6. Environment Configuration

### Backend (`server/.env`)
Copy `server/.env.example` to `server/.env`:
- `PORT=5000` — Express & Socket.IO listening port.
- `MONGODB_URI=mongodb://127.0.0.1:27017/netdrop` — MongoDB connection string.
- `CLIENT_ORIGINS=http://localhost:5173,http://127.0.0.1:5173` — Allowed CORS origins (add LAN HTTPS origin for cross-device tests).
- `PUBLIC_APP_URL=` — Optional public HTTPS URL for QR invite generation.
- `SSL_ENABLED`, `SSL_KEY_PATH`, `SSL_CERT_PATH` — Optional TLS certificates for local HTTPS.
- `DEFAULT_TURN_URL`, `DEFAULT_TURN_USERNAME`, `DEFAULT_TURN_CREDENTIAL` — Optional TURN relay server credentials.

### Frontend (`client/.env`)
Copy `client/.env.example` to `client/.env`:
- `VITE_API_URL=` — Leave empty in development to use the Vite `/api` & `/socket.io` proxy, or specify backend URL in decoupled hosting.
- `VITE_PUBLIC_APP_URL=` — Reachable HTTPS URL used by QR codes (avoid `localhost` when scanning from a phone).
- `VITE_STUN_URLS`, `VITE_TURN_URL`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` — Default ICE configuration.

---

## 7. Installation & Running Commands

### Prerequisites
- **Node.js** >= 18 LTS (verified on Node v24)
- **MongoDB** Server running locally on `127.0.0.1:27017` (or MongoDB Atlas URI in `server/.env`)

### Install Dependencies
```bash
npm run install:all
```

### Run in Development (Backend + Frontend concurrently)
```bash
cp server/.env.example server/.env
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API / Signaling: `http://localhost:5000`

### Production Build & Start
```bash
npm run build
NODE_ENV=production npm start
```

### Run Automated Tests
```bash
npm test
```

---

## 8. HTTPS & Mobile QR Scanning Setup (Cross-Device Testing)

Modern mobile browsers enforce a **Secure Context (HTTPS)** for `navigator.mediaDevices.getUserMedia` (camera QR scanning) and `crypto.subtle`.
1. Generate trusted local TLS certs with `mkcert` (e.g. `mkcert -key-file certs/key.pem -cert-file certs/cert.pem 192.168.1.25 localhost`), or deploy behind an HTTPS reverse proxy (Nginx/Caddy/Cloudflare Tunnel).
2. Set `VITE_SSL_KEY_PATH` / `VITE_SSL_CERT_PATH` (and/or `SSL_ENABLED=true` on server) and open `https://<YOUR-LAN-IP>:5173`.
3. In **Settings → Public / Reachable HTTPS App URL**, enter `https://<YOUR-LAN-IP>:5173` so generated QR codes never point phones to `localhost`.

---

## 9. Verification & Testing Procedure (Tests 1–10)

| # | Test Scenario | Procedure | Expected Result |
|---|---|---|---|
| 1 | Two browser windows | Open two browser windows on `http://localhost:5173`. Create room in Window A; copy URL or Room ID + Token to Window B. Approve Window B. | Connections page shows `DataChannel Open`, `candidateType: host`, RTT in ms. |
| 2 | Two laptops on same Wi-Fi | Start server bound to `0.0.0.0`, open `https://<HOST-LAN-IP>:5173` on both computers, create & join room. | Peers connect directly over LAN (`host` or `srflx` candidate). |
| 3 | Laptop + Mobile QR scan | Configure reachable HTTPS URL in Settings. Open QR Scanner on mobile phone and scan laptop QR. | Mobile parses invite URL, passes token check, awaits host approval, connects. |
| 4 | Small file transfer | Send a `< 1 MB` PDF/image; accept on receiver; verify SHA-256 badge; click Download File. | Downloaded file opens normally and matches original bytes. |
| 5 | Large file transfer | Send a `50–250 MB` file; watch progress %, chunk counters, speed, ETA, and `bufferedAmount`. | Transfers smoothly without UI freeze; speed & ETA update live. |
| 6 | Network disconnect & resume | Mid-transfer, disable Wi-Fi or refresh receiver tab. Reconnect peers (if sender reloaded, click **Reselect File & Resume**). | Transfer verifies SHA-256 and transmits **only missing chunks** from IndexedDB state. |
| 7 | Multi-device mesh (3–4 peers) | Join 3–4 windows to one room, choose **All Approved** on File Transfer page, send file. | Each recipient receives consent prompt and gets independent WebRTC transfer. |
| 8 | Unauthorized access block | Enter wrong token, wrong passcode, or click Reject on host approval queue. | Server returns HTTP 403 / `room:join-rejected`; zero SDP/ICE exchanged. |
| 9 | SHA-256 hash comparison | Compare sender hash preview with receiver verified hash and `certutil -hashfile <file> SHA256` / `sha256sum`. | All 64 hex characters match identically. |
| 10 | TURN relay fallback | Configure TURN server in Settings, set **ICE Transport Policy = relay**, establish connection. | Connections page displays `TURN Relay` badge and `candidateType: relay`. |

---

## 10. Limitations & Future Enhancements

- **Mesh Bandwidth Scaling:** Full-mesh limits rooms to 4 devices; larger rooms would benefit from a WebRTC SFU or relay tree.
- **Strict Symmetric NATs:** Direct P2P fails behind symmetric NATs without an external TURN server (`coturn` recommended for internet deployments).
- **Browser File Handle Persistence:** Browsers revoke `File` object handles upon tab reload for security; resuming after a full sender reload requires reselecting the original file for SHA-256 verification.
- **Future Enhancements:** File System Access API (`showSaveFilePicker`) streaming directly to disk for multi-GB files, end-to-end room key verification SAS fingerprints, and automated `coturn` ephemeral credential generation.
#   C N - P r o  
 