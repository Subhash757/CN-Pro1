import React from 'react';
import {
  CheckCircle2,
  Cpu,
  Globe,
  Layers,
  Lock,
  Network,
  Radio,
  Server,
  ShieldCheck,
} from 'lucide-react';

const CONCEPTS = [
  {
    title: '1. Hybrid Signaling + P2P Architecture',
    detail:
      'NetDrop separates the Control Plane (Node.js + Express + Socket.IO for room authentication, approval, SDP/ICE exchange) from the Data Plane (WebRTC DataChannels directly between peers). The server enforces a strict 64 KB payload limit and never sees file bytes.',
  },
  {
    title: '2. TCP/IP Protocol Suite & Browser Transport Abstraction',
    detail:
      'Signaling runs over HTTPS/HTTP (TCP + TLS + WebSocket). Direct WebRTC DataChannels run SCTP encapsulated inside DTLS over UDP (or TCP via TURN when UDP is blocked). Browsers expose RTCDataChannel rather than raw kernel sockets for sandboxed security.',
  },
  {
    title: '3. IP Addressing, NAT Traversal, STUN & TURN',
    detail:
      'Interactive Connectivity Establishment (ICE) gathers host candidates (local LAN IP), server-reflexive candidates (srflx via STUN public IP/port mapping), and relay candidates (via TURN when symmetric NATs or strict firewalls block direct paths).',
  },
  {
    title: '4. WebRTC Offer/Answer (SDP) & Perfect Negotiation',
    detail:
      'Peers exchange Session Description Protocol (SDP) offers and answers over Socket.IO with deterministic initiator selection and polite-peer glare resolution to connect reliably across up to 4 mesh devices.',
  },
  {
    title: '5. DTLS Encryption & SCTP Multiplexing',
    detail:
      'WebRTC mandates Datagram Transport Layer Security (DTLS 1.2+) for key exchange and payload confidentiality. Stream Control Transmission Protocol (SCTP) provides ordered, reliable delivery across separate netdrop-control and netdrop-data channels.',
  },
  {
    title: '6. Application-Layer Fragmentation & Framing',
    detail:
      'Files are sliced into configurable chunks (default 64 KB) below SCTP maxMessageSize and wrapped in a compact 72-byte binary header: 36B transfer UUID + 4B big-endian chunk index + 32B per-chunk SHA-256 digest.',
  },
  {
    title: '7. Flow Control & Backpressure Handling',
    detail:
      'Before calling dataChannel.send(), the sender monitors dataChannel.bufferedAmount against a high-water mark (default 1 MB) and awaits the bufferedamountlow event (threshold 256 KB) to prevent memory exhaustion and SCTP queue overflow.',
  },
  {
    title: '8. Windowed Acknowledgements & IndexedDB Resume',
    detail:
      'The receiver verifies each chunk digest, persists chunks in IndexedDB, and returns batched CHUNK_ACK (or CHUNK_NACK) frames. After disconnection, peers exchange missing chunk index ranges and re-verify file SHA-256 on sender file reselection.',
  },
  {
    title: '9. End-to-End SHA-256 Integrity Verification',
    detail:
      'A dedicated Web Worker streams 1 MB file slices using O(1) memory to compute full-file SHA-256 before transmission and again after ordered reassembly on the receiver before enabling download.',
  },
  {
    title: '10. Mesh Scaling Limitations (O(N²) Connections)',
    detail:
      'Full-mesh P2P requires N(N-1)/2 peer links and N-1 upload streams during group broadcasts. NetDrop caps rooms at 4 devices to keep client bandwidth and CPU predictable; larger rooms require an SFU or relay tree.',
  },
];

const TEST_CASES = [
  'Test 1: Open NetDrop in two browser windows, create a room, approve the second window, and verify WebRTC DataChannel state reaches open.',
  'Test 2: Open NetDrop across two computers on the same Wi-Fi using LAN/HTTPS URL and verify host/srflx ICE connection.',
  'Test 3: Scan the generated QR code from a mobile phone (HTTPS URL configured in Settings) and join the room.',
  'Test 4: Send a small file, accept on receiver, verify SHA-256 match badge, download and compare file contents.',
  'Test 5: Send a large file (e.g. 50–200 MB) and observe chunk progress, bufferedAmount backpressure, speed (MB/s), and ETA.',
  'Test 6: Interrupt network/tab mid-transfer, reconnect peers (reselect source file if tab reloaded), verify SHA-256 check and missing-chunk-only resume.',
  'Test 7: Connect 3–4 devices in a mesh room and broadcast a file with recipient consent.',
  'Test 8: Attempt joining with an invalid token, wrong passcode, or unapproved request and confirm server rejection.',
  'Test 9: Compare sender pre-transfer SHA-256 preview with receiver verified SHA-256 hash and OS certutil/sha256sum output.',
  'Test 10: Configure a TURN server in Settings, set ICE Transport Policy to "relay", and confirm Connections page shows candidateType: relay (TURN Relay).',
];

export function AboutProjectPage() {
  return (
    <div className="space-y-8 pb-8">
      <section className="nd-card p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-400">
            <Network className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">
              About NetDrop — Computer Networks Architecture
            </h1>
            <p className="text-sm text-slate-400">
              B.E. Computer Science / Information Science Academic Project Reference
            </p>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-300">
          NetDrop demonstrates practical Computer Networks engineering by combining a lightweight
          Node.js + Socket.IO signaling control plane, MongoDB metadata persistence, and direct
          peer-to-peer WebRTC DataChannels for encrypted file transfer and real-time chat.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-violet-300">
              <Server className="h-4 w-4" />
              Signaling Server
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Exchanges SDP &amp; ICE candidates + room approvals. Never stores or forwards file
              payloads.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-cyan-300">
              <Radio className="h-4 w-4" />
              WebRTC DataChannel
            </div>
            <p className="mt-1 text-xs text-slate-400">
              DTLS-encrypted SCTP streams carry 64 KB binary frames and JSON control ACKs directly
              peer-to-peer.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
              <Globe className="h-4 w-4" />
              Optional TURN Relay
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Relays encrypted transport packets only when symmetric NAT/firewalls prevent direct
              ICE paths; never persists files.
            </p>
          </div>
        </div>
      </section>

      {/* Protocol Stack Diagram */}
      <section className="nd-card p-6">
        <div className="flex items-center gap-2 text-base font-semibold text-white">
          <Layers className="h-5 w-5 text-cyan-400" />
          NetDrop Protocol Stack
        </div>
        <div className="mt-4 grid gap-2 text-center text-xs font-medium">
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/15 py-2.5 text-indigo-200">
            Application Layer: NetDrop Chunk Framing (72B Header + 64KB Slice + SHA-256) &amp;
            Control JSON (Offers, ACKs, Chat)
          </div>
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/15 py-2.5 text-cyan-200">
            WebRTC DataChannel Transport: SCTP (Ordered, Reliable Multiplexed Streams)
          </div>
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/15 py-2.5 text-emerald-200">
            Security Layer: DTLS 1.2 / 1.3 End-to-End Transport Encryption
          </div>
          <div className="rounded-xl border border-violet-500/30 bg-violet-500/15 py-2.5 text-violet-200">
            NAT Traversal: ICE (Host, STUN srflx, TURN relay Candidates)
          </div>
          <div className="rounded-xl border border-slate-700 bg-navy-950 py-2.5 text-slate-300">
            Network &amp; Underlying Transport: UDP / TCP over IPv4 / IPv6
          </div>
        </div>
      </section>

      {/* Concepts Grid */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 text-lg font-bold text-white">
          <Cpu className="h-5 w-5 text-indigo-400" />
          Computer Networks Concepts Implemented
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {CONCEPTS.map((c) => (
            <div key={c.title} className="nd-card p-5">
              <h3 className="text-sm font-semibold text-white">{c.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">{c.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Security & Browser Context */}
      <section className="nd-card space-y-3 p-6">
        <div className="flex items-center gap-2 text-base font-semibold text-white">
          <Lock className="h-5 w-5 text-emerald-400" />
          Browser Security Requirements (HTTPS Secure Context)
        </div>
        <p className="text-xs leading-relaxed text-slate-300">
          In production deployments across LAN or internet devices, browsers require HTTPS (Secure
          Context) to allow camera QR scanning (<code>navigator.mediaDevices.getUserMedia</code>)
          and hardware-accelerated <code>window.crypto.subtle</code> hashing. Furthermore, QR invite
          links must use a reachable HTTPS host rather than <code>localhost</code> so smartphones and
          secondary computers resolve the signaling origin properly.
        </p>
      </section>

      {/* 10 Academic Tests */}
      <section className="nd-card p-6">
        <div className="flex items-center gap-2 text-base font-semibold text-white">
          <ShieldCheck className="h-5 w-5 text-cyan-400" />
          Verification &amp; Testing Checklist (Tests 1–10)
        </div>
        <div className="mt-4 grid gap-2.5">
          {TEST_CASES.map((tc) => (
            <div
              key={tc}
              className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-navy-950/70 px-4 py-2.5 text-xs text-slate-300"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{tc}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
