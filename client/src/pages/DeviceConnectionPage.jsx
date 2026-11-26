import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Cpu,
  LogOut,
  Radio,
  RefreshCw,
  Shield,
  UserX,
  Wifi,
} from 'lucide-react';
import { useNetDrop } from '../context/NetDropContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { EmptyState } from '../components/common/EmptyState.jsx';
import { ConfirmDialog } from '../components/common/ConfirmDialog.jsx';
import { ApprovalQueuePanel } from '../components/webrtc/ApprovalQueuePanel.jsx';
import { MeshTopologyDiagram } from '../components/webrtc/MeshTopologyDiagram.jsx';
import { formatBytes, formatDuration } from '../utils/formatters.js';

export function DeviceConnectionPage() {
  const {
    deviceName,
    selfPeerId,
    room,
    roomRole,
    peersList,
    peerManager,
    kickPeer,
    leaveRoom,
    closeRoomAsOwner,
    addToast,
  } = useNetDrop();

  const [kickTarget, setKickTarget] = useState(null);

  const handleIceRestart = async (peerId, name) => {
    await peerManager.restartIce(peerId);
    addToast({
      type: 'info',
      title: 'ICE Restart Triggered',
      message: `Renegotiating WebRTC ICE candidates with ${name}.`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Device Connections &amp; WebRTC Inspector</h1>
          <p className="text-sm text-slate-400">
            Real-time peer states, ICE candidate telemetry, RTT latency, and mesh topology.
          </p>
        </div>
        {room && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={leaveRoom} className="nd-btn-secondary text-xs">
              <LogOut className="h-3.5 w-3.5" />
              Disconnect Safely
            </button>
            {roomRole === 'owner' && (
              <button type="button" onClick={closeRoomAsOwner} className="nd-btn-danger text-xs">
                Close Room
              </button>
            )}
          </div>
        )}
      </div>

      <ApprovalQueuePanel />

      <div className="grid gap-6 lg:grid-cols-2">
        <MeshTopologyDiagram
          selfDeviceName={deviceName}
          peers={peersList}
          roomId={room?.roomId}
        />

        <div className="nd-card space-y-4 p-5">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-indigo-400" />
            <h3 className="text-base font-semibold text-white">Local Peer Identity &amp; Transport</h3>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-3">
              <p className="text-slate-400">Device Display Name</p>
              <p className="mt-1 text-sm font-semibold text-white">{deviceName}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-3">
              <p className="text-slate-400">Session Peer ID</p>
              <p className="mt-1 font-mono text-cyan-300">{selfPeerId}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-3">
              <p className="text-slate-400">Active Room</p>
              <p className="mt-1 font-mono text-white">
                {room ? `${room.roomId} (${roomRole})` : 'Not connected'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-3">
              <p className="text-slate-400">Encryption &amp; Framing</p>
              <p className="mt-1 text-slate-200">DTLS 1.2+ / SCTP DataChannel</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-navy-950/60 p-3.5 text-xs leading-relaxed text-slate-400">
            <strong className="text-slate-200">Why Mesh Caps at 4 Peers:</strong> Each connected
            browser maintains separate <code>RTCPeerConnection</code> and DTLS/SCTP contexts for
            every peer (<code>N(N-1)/2</code> total connections). Capping rooms at 4 devices avoids
            saturating a sender&apos;s upload bandwidth during group broadcasts.
          </div>
        </div>
      </div>

      {/* Connected Peer Cards */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-white">
          Peer Connections ({peersList.length})
        </h2>

        {peersList.length === 0 ? (
          <EmptyState
            icon={Radio}
            title="No Active Peer Connections"
            description="Create a room or join an existing room to negotiate WebRTC ICE candidates and open DataChannels."
            action={
              <div className="flex gap-3">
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
          <div className="grid gap-4 md:grid-cols-2">
            {peersList.map((peer) => {
              const durationMs = peer.connectedAt ? Date.now() - peer.connectedAt : 0;
              return (
                <div key={peer.peerId} className="nd-card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-white">{peer.deviceName}</h3>
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                          {peer.role}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-slate-400">{peer.peerId}</p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <StatusBadge status={peer.connectionMode} />
                      <StatusBadge
                        status={peer.dataChannelState === 'open' ? 'open' : peer.connectionState}
                        pulse={peer.dataChannelState === 'open'}
                      />
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                    <div className="rounded-lg bg-navy-950/70 p-2.5">
                      <p className="text-slate-500">ICE State</p>
                      <p className="mt-0.5 font-medium text-slate-200">{peer.iceConnectionState}</p>
                    </div>
                    <div className="rounded-lg bg-navy-950/70 p-2.5">
                      <p className="text-slate-500">Candidate Type</p>
                      <p className="mt-0.5 font-mono font-medium text-cyan-300">
                        {peer.candidateType} / {peer.remoteCandidateType}
                      </p>
                    </div>
                    <div className="rounded-lg bg-navy-950/70 p-2.5">
                      <p className="text-slate-500">RTT Latency</p>
                      <p className="mt-0.5 font-mono font-medium text-emerald-300">
                        {typeof peer.rttMs === 'number' ? `${peer.rttMs} ms` : 'Measuring...'}
                      </p>
                    </div>
                    <div className="rounded-lg bg-navy-950/70 p-2.5">
                      <p className="text-slate-500">Transport / MaxMsg</p>
                      <p className="mt-0.5 font-mono text-slate-200">
                        {peer.protocol} · {formatBytes(peer.maxMessageSize || 65536, 0)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-navy-950/70 p-2.5">
                      <p className="text-slate-500">Channel Buffers</p>
                      <p className="mt-0.5 font-mono text-slate-200">
                        {formatBytes(peer.bufferedAmount || 0, 1)} queued
                      </p>
                    </div>
                    <div className="rounded-lg bg-navy-950/70 p-2.5">
                      <p className="text-slate-500">Connected Time</p>
                      <p className="mt-0.5 font-mono text-slate-200">
                        {durationMs > 0 ? formatDuration(durationMs) : 'Connecting'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-navy-950/50 px-3 py-2 font-mono text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Wifi className="h-3.5 w-3.5 text-indigo-400" />
                      Local: {peer.localAddress}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Activity className="h-3.5 w-3.5 text-cyan-400" />
                      Remote: {peer.remoteAddress}
                    </span>
                  </div>

                  {(peer.connectionState === 'failed' ||
                    peer.iceConnectionState === 'failed' ||
                    peer.iceConnectionState === 'disconnected') && (
                    <div className="mt-3 space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                      <p className="flex items-center gap-1.5 font-semibold text-amber-300">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        WebRTC ICE Connection Blocked / Disconnected
                      </p>
                      <p className="font-mono text-[11px] text-slate-300">
                        Gathered Local: {peer.gatheredLocalTypes?.join(', ') || 'none'} · Remote:{' '}
                        {peer.gatheredRemoteTypes?.join(', ') || 'none'}
                        {peer.usesMdns ? ' (mDNS .local)' : ''}
                      </p>
                      {peer.iceError && (
                        <p className="font-mono text-[11px] text-rose-300">{peer.iceError}</p>
                      )}
                      <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-amber-100/90">
                        <li>
                          <strong>Brave Browser:</strong> Set{' '}
                          <code>brave://settings/privacy</code> → WebRTC IP Handling Policy to{' '}
                          <em>Default</em> (disable &quot;Disable Non-Proxied UDP&quot;).
                        </li>
                        <li>
                          <strong>Windows Firewall / mDNS:</strong> Public Wi-Fi profiles drop
                          inbound UDP &amp; mDNS <code>.local</code> multicast; switch Wi-Fi to
                          Private or allow Brave/Chrome through Windows Firewall.
                        </li>
                        <li>
                          <strong>Hotspot / Strict NAT:</strong> If AP isolation or symmetric NAT
                          blocks direct paths, configure a <strong>TURN server</strong> in{' '}
                          <Link to="/settings" className="underline">
                            Settings
                          </Link>
                          .
                        </li>
                      </ul>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Cpu className="h-3.5 w-3.5" />
                        Sent: {formatBytes(peer.bytesSent || 0)}
                      </span>
                      <span>Recv: {formatBytes(peer.bytesReceived || 0)}</span>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleIceRestart(peer.peerId, peer.deviceName)}
                        className="nd-btn-secondary px-3 py-1.5 text-xs"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        ICE Restart
                      </button>
                      {roomRole === 'owner' && (
                        <button
                          type="button"
                          onClick={() => setKickTarget(peer)}
                          className="nd-btn-danger px-3 py-1.5 text-xs"
                        >
                          <UserX className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(kickTarget)}
        title="Remove Participant?"
        message={`Remove "${kickTarget?.deviceName}" from the room? Their WebRTC connection will terminate and they will not be allowed to rejoin this session.`}
        confirmLabel="Remove Participant"
        onConfirm={() => {
          if (kickTarget) kickPeer(kickTarget.peerId);
          setKickTarget(null);
        }}
        onCancel={() => setKickTarget(null)}
      />
    </div>
  );
}
