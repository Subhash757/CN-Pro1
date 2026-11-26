import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, MessageSquare, Send, Users } from 'lucide-react';
import { useNetDrop } from '../context/NetDropContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { EmptyState } from '../components/common/EmptyState.jsx';
import { formatShortTime } from '../utils/formatters.js';

export function LiveChatPage() {
  const {
    deviceName,
    room,
    peersList,
    openChannelPeers,
    chatMessages,
    sendChatMessage,
  } = useNetDrop();

  const [draft, setDraft] = useState('');
  const [targetPeerId, setTargetPeerId] = useState('all');
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length]);

  const handleSend = (e) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const sent = sendChatMessage(draft, targetPeerId);
    if (sent) {
      setDraft('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Real-Time P2P Chat</h1>
          <p className="text-sm text-slate-400">
            Messages transmit directly across DTLS-encrypted WebRTC DataChannels (never through
            Socket.IO).
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
          <Lock className="h-3.5 w-3.5" />
          E2E DataChannel Messaging
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-4">
        {/* Peer Online Status Sidebar */}
        <aside className="nd-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Room Participants</h2>
            <span className="text-xs text-slate-400">{peersList.length + (room ? 1 : 0)}</span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs">
              <span className="font-medium text-white">{deviceName} (You)</span>
              <StatusBadge status="open" label="Online" />
            </div>

            {peersList.map((peer) => {
              const online = peer.controlChannelState === 'open';
              return (
                <div
                  key={peer.peerId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-navy-950/70 px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-slate-200">{peer.deviceName}</span>
                  <StatusBadge
                    status={online ? 'open' : 'disconnected'}
                    label={online ? 'Online' : 'Offline'}
                    pulse={online}
                  />
                </div>
              );
            })}

            {peersList.length === 0 && (
              <p className="pt-2 text-xs text-slate-500">
                No other peers connected in this room yet.
              </p>
            )}
          </div>
        </aside>

        {/* Chat Stream */}
        <section className="nd-card flex h-[540px] flex-col lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <MessageSquare className="h-4 w-4 text-cyan-400" />
              {room ? `Room ${room.roomId} Session Chat` : 'No Active Room'}
            </div>

            {openChannelPeers.length > 0 && (
              <select
                value={targetPeerId}
                onChange={(e) => setTargetPeerId(e.target.value)}
                className="nd-input w-auto py-1 text-xs"
              >
                <option value="all">Send to: All Connected Peers</option>
                {openChannelPeers.map((peer) => (
                  <option key={peer.peerId} value={peer.peerId}>
                    Direct to: {peer.deviceName}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-5">
            {openChannelPeers.length === 0 && chatMessages.length === 0 ? (
              <EmptyState
                icon={Users}
                title="Connect to a Peer to Start Chatting"
                description="Once a WebRTC DataChannel is open with another device, send real-time encrypted messages here."
                action={
                  <Link to="/join-room" className="nd-btn-primary text-xs">
                    Join or Create a Room
                  </Link>
                }
              />
            ) : chatMessages.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">
                Channel open! Send the first peer-to-peer message below.
              </div>
            ) : (
              chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.isSelf ? 'items-end' : 'items-start'}`}
                >
                  <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-400">
                    <span className="font-medium text-slate-300">
                      {msg.isSelf ? 'You' : msg.senderDevice}
                    </span>
                    {msg.targetPeerId !== 'all' && (
                      <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] text-violet-300">
                        Direct
                      </span>
                    )}
                    <span>{formatShortTime(msg.timestamp)}</span>
                  </div>
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      msg.isSelf
                        ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white'
                        : 'border border-slate-800 bg-navy-950 text-slate-100'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="flex items-center gap-2 border-t border-slate-800 p-4"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                openChannelPeers.length > 0
                  ? 'Type a peer-to-peer message...'
                  : 'Connect to a peer DataChannel first...'
              }
              disabled={openChannelPeers.length === 0}
              className="nd-input flex-1"
            />
            <button
              type="submit"
              disabled={openChannelPeers.length === 0 || !draft.trim()}
              className="nd-btn-primary px-4 py-2.5"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
