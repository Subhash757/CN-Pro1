import React from 'react';
import { Server, Wifi } from 'lucide-react';

export function MeshTopologyDiagram({ selfDeviceName, peers = [], roomId }) {
  const nodes = [
    { id: 'self', label: selfDeviceName || 'This Device', isSelf: true, mode: 'local' },
    ...peers.slice(0, 3).map((p) => ({
      id: p.peerId,
      label: p.deviceName,
      isSelf: false,
      connected: p.dataChannelState === 'open',
      mode: p.connectionMode,
    })),
  ];

  // Coordinates for up to 4 mesh devices around center signaling note
  const positions = [
    { x: 110, y: 70 },
    { x: 370, y: 70 },
    { x: 110, y: 215 },
    { x: 370, y: 215 },
  ];

  const totalPeers = nodes.length;
  const meshLinksCount = (totalPeers * (totalPeers - 1)) / 2;

  return (
    <div className="nd-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-white">P2P Mesh &amp; Signaling Topology</h3>
          <p className="text-xs text-slate-400">
            Socket.IO handles signaling only · Files &amp; chat travel directly via WebRTC DataChannels
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded bg-cyan-400" /> Direct P2P
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded bg-amber-400" /> TURN Relay
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t border-dashed border-violet-400" /> Signaling
          </span>
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800/80 bg-navy-950/90 p-3">
        <svg viewBox="0 0 480 280" className="mx-auto h-64 w-full max-w-xl">
          {/* Signaling hub in middle */}
          {nodes.map((n, idx) => {
            const pos = positions[idx];
            return (
              <line
                key={`sig-${n.id}`}
                x1={240}
                y1={142}
                x2={pos.x}
                y2={pos.y}
                stroke="#8b5cf6"
                strokeWidth="1.5"
                strokeDasharray="4 4"
                strokeOpacity="0.45"
              />
            );
          })}

          {/* Mesh peer-to-peer edges */}
          {nodes.map((nodeA, i) =>
            nodes.slice(i + 1).map((nodeB, jOffset) => {
              const j = i + 1 + jOffset;
              const p1 = positions[i];
              const p2 = positions[j];
              const isRelay = nodeA.mode === 'turn_relay' || nodeB.mode === 'turn_relay';
              const isOpen =
                (nodeA.isSelf && nodeB.connected) ||
                (nodeB.isSelf && nodeA.connected) ||
                (nodeA.connected && nodeB.connected);

              return (
                <line
                  key={`mesh-${nodeA.id}-${nodeB.id}`}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={isRelay ? '#f59e0b' : isOpen ? '#06b6d4' : '#475569'}
                  strokeWidth={isOpen ? '2.5' : '1.5'}
                  strokeOpacity={isOpen ? '0.9' : '0.45'}
                />
              );
            })
          )}

          {/* Signaling Server Node */}
          <g transform="translate(240, 142)">
            <rect
              x="-58"
              y="-22"
              width="116"
              height="44"
              rx="10"
              fill="#16203d"
              stroke="#8b5cf6"
              strokeWidth="1.5"
            />
            <text
              x="0"
              y="-3"
              textAnchor="middle"
              fill="#e2e8f0"
              fontSize="10"
              fontWeight="600"
            >
              Signaling Server
            </text>
            <text x="0" y="11" textAnchor="middle" fill="#a78bfa" fontSize="9">
              SDP / ICE Only
            </text>
          </g>

          {/* Device Nodes */}
          {nodes.map((node, idx) => {
            const pos = positions[idx];
            return (
              <g key={node.id} transform={`translate(${pos.x}, ${pos.y})`}>
                <rect
                  x="-76"
                  y="-24"
                  width="152"
                  height="48"
                  rx="12"
                  fill={node.isSelf ? '#1e293b' : '#0f172a'}
                  stroke={node.isSelf ? '#3b82f6' : node.connected ? '#06b6d4' : '#475569'}
                  strokeWidth="2"
                />
                <text
                  x="0"
                  y="-3"
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize="11"
                  fontWeight="600"
                >
                  {node.label.slice(0, 18)}
                </text>
                <text
                  x="0"
                  y="13"
                  textAnchor="middle"
                  fill={node.isSelf ? '#60a5fa' : node.connected ? '#22d3ee' : '#94a3b8'}
                  fontSize="9"
                >
                  {node.isSelf
                    ? 'Local Peer (You)'
                    : node.connected
                    ? node.mode === 'turn_relay'
                      ? 'Connected (TURN)'
                      : 'DataChannel Open'
                    : 'Negotiating ICE...'}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <Wifi className="h-3.5 w-3.5 text-cyan-400" />
          Active Mesh Links: <strong className="text-slate-200">{meshLinksCount}</strong> (for{' '}
          {totalPeers} peers, max 4)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Server className="h-3.5 w-3.5 text-violet-400" />
          Room: <strong className="font-mono text-slate-200">{roomId || 'Not Joined'}</strong>
        </span>
      </div>
    </div>
  );
}
