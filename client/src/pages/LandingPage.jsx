import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Cpu,
  HardDriveDownload,
  Lock,
  MessageSquare,
  Network,
  PlusCircle,
  QrCode,
  Radio,
  RefreshCw,
  ShieldCheck,
  Users,
  Zap,
} from 'lucide-react';
import logoSvg from '../assets/logo.svg';

const HIGHLIGHTS = [
  {
    icon: Radio,
    title: 'Direct WebRTC DataChannels',
    description:
      'Files and messages travel straight from device to device over DTLS-encrypted SCTP DataChannels without cloud staging.',
  },
  {
    icon: ShieldCheck,
    title: 'End-to-End SHA-256 Integrity',
    description:
      'Every 64 KB chunk carries a 32-byte SHA-256 digest and full-file checksums are verified in a background Web Worker.',
  },
  {
    icon: RefreshCw,
    title: 'Resumable IndexedDB Transfers',
    description:
      'Interrupted connections preserve verified chunks in IndexedDB and resume seamlessly from missing chunk ranges.',
  },
  {
    icon: QrCode,
    title: 'QR & Token Room Access',
    description:
      'Private rooms pair unguessable cryptographic tokens, optional passcodes, and host approval before signaling begins.',
  },
  {
    icon: Users,
    title: 'Up to 4-Peer Mesh Network',
    description:
      'Connect laptops, desktops, and mobile browsers simultaneously with targeted sending or consent-based broadcasts.',
  },
  {
    icon: MessageSquare,
    title: 'Real-Time P2P Chat & Telemetry',
    description:
      'Exchange encrypted messages over DataChannels and inspect ICE candidate types (host, srflx, relay), RTT, and speed.',
  },
];

export function LandingPage() {
  return (
    <div className="space-y-10 pb-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-indigo-500/20 bg-gradient-to-br from-navy-900 via-navy-900 to-indigo-950/60 p-8 sm:p-12">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-violet-600/15 blur-3xl" />
        <div className="absolute -bottom-24 left-12 h-72 w-72 rounded-full bg-blue-600/15 blur-3xl" />

        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-1 text-xs font-semibold text-cyan-300">
            <Network className="h-3.5 w-3.5" />
            Computer Networks Project · WebRTC + Socket.IO Signaling + IndexedDB
          </div>

          <div className="mt-5 flex items-center gap-4">
            <img src={logoSvg} alt="NetDrop" className="h-14 w-14 rounded-2xl shadow-glow" />
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
                NetDrop
              </h1>
              <p className="text-sm font-medium text-indigo-300 sm:text-base">
                Secure Peer-to-Peer File Sharing &amp; Communication Platform
              </p>
            </div>
          </div>

          <p className="mt-6 text-base leading-relaxed text-slate-300 sm:text-lg">
            Transfer files directly between computers, laptops, and smartphones with{' '}
            <strong className="text-white">zero centralized file storage</strong>. Node.js and
            Socket.IO handle only room authentication and WebRTC signaling (SDP/ICE), while file
            chunks stream directly over encrypted peer-to-peer DataChannels.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/create-room" className="nd-btn-primary px-5 py-3 text-sm">
              <PlusCircle className="h-4 w-4" />
              Create Sharing Room
            </Link>
            <Link to="/join-room" className="nd-btn-secondary px-5 py-3 text-sm">
              <Users className="h-4 w-4" />
              Join Existing Room
            </Link>
            <Link to="/scan" className="nd-btn-secondary px-5 py-3 text-sm">
              <QrCode className="h-4 w-4 text-cyan-400" />
              Scan QR Code
            </Link>
            <Link to="/dashboard" className="nd-btn-secondary px-5 py-3 text-sm">
              Open Dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Architecture Strip */}
      <section className="nd-card p-6">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-violet-300">
              <Zap className="h-4 w-4" />
              1. Control Plane (Signaling)
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Express + Socket.IO exchanges room approvals, SDP offers/answers, and ICE candidates.
              Strict 64 KB payload cap guarantees file data never touches the server.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-cyan-300">
              <Lock className="h-4 w-4" />
              2. Data Plane (WebRTC Mesh)
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Peers establish direct DTLS-encrypted SCTP DataChannels via STUN (or optional TURN
              relay when symmetric NAT blocks direct paths) with real-time backpressure control.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
              <HardDriveDownload className="h-4 w-4" />
              3. Persistence &amp; Verification
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Received chunks persist locally in browser IndexedDB for crash/disconnect resume;
              MongoDB stores only transfer metadata, room state, and analytics.
            </p>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {HIGHLIGHTS.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="nd-card-interactive p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-indigo-400">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-white">{item.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{item.description}</p>
            </div>
          );
        })}
      </section>

      {/* Academic Footer CTA */}
      <section className="nd-card flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">
              Inspect Computer Networks Concepts &amp; Protocol Stack
            </h3>
            <p className="text-xs text-slate-400">
              Explore TCP/IP layering, ICE/STUN/TURN negotiation, SCTP chunk framing, and test guide.
            </p>
          </div>
        </div>
        <Link to="/about" className="nd-btn-primary">
          View Architecture &amp; Guide
          <ArrowRight className="h-4 w-4" />
        </Link>
      </section>
    </div>
  );
}
