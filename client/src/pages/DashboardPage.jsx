import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  Database,
  Download,
  FileCheck2,
  HardDrive,
  PlusCircle,
  Radio,
  Send,
  ShieldCheck,
  Users,
  Wifi,
} from 'lucide-react';
import { useNetDrop } from '../context/NetDropContext.jsx';
import { netdropApi } from '../services/api.js';
import { formatBytes, formatSpeed, formatTimestamp } from '../utils/formatters.js';
import { MetricCard } from '../components/common/MetricCard.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { EmptyState } from '../components/common/EmptyState.jsx';
import logoSvg from '../assets/logo.svg';

export function DashboardPage() {
  const {
    deviceName,
    socketConnected,
    room,
    peersList,
    openChannelPeers,
    transfers,
  } = useNetDrop();

  const [analytics, setAnalytics] = useState(null);
  const [recentHistory, setRecentHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      netdropApi.getAnalytics(30).catch(() => null),
      netdropApi.listTransfers({ limit: 5 }).catch(() => null),
    ])
      .then(([analyticsRes, transfersRes]) => {
        if (!active) return;
        if (analyticsRes?.summary) setAnalytics(analyticsRes.summary);
        if (transfersRes?.transfers) setRecentHistory(transfersRes.transfers);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [transfers.outgoing.length, transfers.incoming.length]);

  const activeAvgRtt = (() => {
    const rtts = openChannelPeers.map((p) => p.rttMs).filter((r) => typeof r === 'number');
    if (!rtts.length) return null;
    return Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length);
  })();

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <section className="nd-card relative overflow-hidden p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <img src={logoSvg} alt="NetDrop" className="h-12 w-12 shrink-0 rounded-2xl shadow-glow" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-white">Welcome back, {deviceName}</h1>
                <StatusBadge
                  status={openChannelPeers.length > 0 ? 'connected' : socketConnected ? 'connecting' : 'disconnected'}
                  label={
                    openChannelPeers.length > 0
                      ? `${openChannelPeers.length} P2P Link Active`
                      : socketConnected
                      ? 'Signaling Ready'
                      : 'Server Offline'
                  }
                  pulse={openChannelPeers.length > 0}
                />
              </div>
              <p className="mt-1.5 text-sm text-slate-400">
                Create or join an authenticated room to stream files directly across browsers over
                WebRTC DataChannels.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link to="/transfer" className="nd-btn-primary">
              <Send className="h-4 w-4" />
              Send Files
            </Link>
            <Link
              to={room ? '/transfer' : '/join-room'}
              className="nd-btn-secondary"
            >
              <Download className="h-4 w-4 text-cyan-400" />
              Receive Files
            </Link>
            <Link to="/create-room" className="nd-btn-secondary">
              <PlusCircle className="h-4 w-4 text-violet-400" />
              Create Sharing Room
            </Link>
            <Link to="/join-room" className="nd-btn-secondary">
              <Users className="h-4 w-4 text-emerald-400" />
              Join Room
            </Link>
          </div>
        </div>
      </section>

      {/* KPI Metrics */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Total Files Transferred"
          value={loading ? '...' : String(analytics?.completedFiles ?? 0)}
          subtitle={`${analytics?.verifiedCount ?? 0} SHA-256 verified`}
          icon={FileCheck2}
          accent="indigo"
        />
        <MetricCard
          title="Total Data Transferred"
          value={loading ? '...' : formatBytes(analytics?.totalBytesCompleted ?? 0)}
          subtitle={`Avg Speed: ${formatSpeed(analytics?.avgSpeedBps ?? 0)}`}
          icon={HardDrive}
          accent="cyan"
        />
        <MetricCard
          title="Connected Devices"
          value={`${openChannelPeers.length} / ${room ? room.maxParticipants - 1 : 3}`}
          subtitle={room ? `Room ${room.roomId}` : 'Not in a sharing room'}
          icon={Radio}
          accent="emerald"
        />
        <MetricCard
          title="Network Status"
          value={
            openChannelPeers.length > 0
              ? activeAvgRtt !== null
                ? `${activeAvgRtt} ms RTT`
                : 'P2P Open'
              : socketConnected
              ? 'Signaling Up'
              : 'Offline'
          }
          subtitle={
            openChannelPeers[0]?.connectionMode === 'turn_relay'
              ? 'Path: TURN Relay'
              : openChannelPeers.length > 0
              ? `Path: Direct P2P (${openChannelPeers[0]?.candidateType || 'ICE'})`
              : 'Socket.IO standby'
          }
          icon={Wifi}
          accent="amber"
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Connected Devices Panel */}
        <section className="nd-card p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">Connected Devices</h2>
              <p className="text-xs text-slate-400">
                Active peers in your current WebRTC mesh session
              </p>
            </div>
            <Link
              to="/connections"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-400 hover:text-indigo-300"
            >
              Inspect Mesh <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4">
            {peersList.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No peers connected yet"
                description="Create a room and share the QR code or room credentials to establish a WebRTC DataChannel."
                action={
                  <div className="flex gap-2">
                    <Link to="/create-room" className="nd-btn-primary text-xs">
                      Create Room
                    </Link>
                    <Link to="/join-room" className="nd-btn-secondary text-xs">
                      Join Room
                    </Link>
                  </div>
                }
              />
            ) : (
              <div className="space-y-2.5">
                {peersList.map((peer) => (
                  <div
                    key={peer.peerId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-navy-950/70 px-4 py-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white">{peer.deviceName}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                          {peer.role}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                        {peer.protocol} · Candidate: {peer.candidateType}
                        {typeof peer.rttMs === 'number' ? ` · ${peer.rttMs} ms` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={peer.connectionMode} />
                      <StatusBadge
                        status={peer.dataChannelState === 'open' ? 'open' : peer.connectionState}
                        pulse={peer.dataChannelState === 'open'}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Recent Transfer History Panel */}
        <section className="nd-card p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">Recent Transfer History</h2>
              <p className="text-xs text-slate-400">
                Metadata logged in MongoDB (file payloads stay peer-to-peer)
              </p>
            </div>
            <Link
              to="/history"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-400 hover:text-indigo-300"
            >
              Full History <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4">
            {recentHistory.length === 0 ? (
              <EmptyState
                icon={Database}
                title="No transfer history recorded"
                description="Completed, failed, or interrupted WebRTC file transfers will appear here with speed and SHA-256 verification metadata."
                action={
                  <Link to="/transfer" className="nd-btn-secondary text-xs">
                    Go to File Transfer
                  </Link>
                }
              />
            ) : (
              <div className="space-y-2.5">
                {recentHistory.map((item) => (
                  <div
                    key={item._id || `${item.transferId}-${item.receiverPeerId}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-navy-950/70 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{item.fileName}</p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {item.senderDevice} → {item.receiverDevice} · {formatBytes(item.fileSize)} ·{' '}
                        {formatTimestamp(item.startedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {item.integrityVerified && (
                        <span
                          className="inline-flex items-center gap-1 text-xs text-emerald-400"
                          title="SHA-256 verified"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                        </span>
                      )}
                      <StatusBadge status={item.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Quick Signaling & Architecture Reminder */}
      <section className="nd-card flex flex-wrap items-center justify-between gap-4 border-indigo-500/20 px-5 py-4">
        <div className="flex items-center gap-3">
          <Activity className="h-5 w-5 text-cyan-400" />
          <p className="text-xs text-slate-300">
            <strong>Architecture Note:</strong> Socket.IO signaling negotiates sessions; actual file
            transfers stream directly between browsers over DTLS-encrypted SCTP DataChannels.
          </p>
        </div>
        <Link to="/analytics" className="text-xs font-semibold text-indigo-400 hover:text-indigo-300">
          View Network Analytics →
        </Link>
      </section>
    </div>
  );
}
