import React from 'react';

const VARIANTS = {
  connected: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  completed: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  open: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  direct_p2p: 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300',
  turn_relay: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  connecting: 'border-blue-500/30 bg-blue-500/15 text-blue-300',
  in_progress: 'border-indigo-500/30 bg-indigo-500/15 text-indigo-300',
  hashing: 'border-violet-500/30 bg-violet-500/15 text-violet-300',
  verifying: 'border-violet-500/30 bg-violet-500/15 text-violet-300',
  incoming_offer: 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300',
  awaiting_accept: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  awaiting_verification: 'border-violet-500/30 bg-violet-500/15 text-violet-300',
  paused: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  interrupted: 'border-orange-500/30 bg-orange-500/15 text-orange-300',
  ready_to_resume: 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300',
  failed: 'border-rose-500/30 bg-rose-500/15 text-rose-300',
  rejected: 'border-rose-500/30 bg-rose-500/15 text-rose-300',
  cancelled: 'border-slate-600/40 bg-slate-700/30 text-slate-300',
  disconnected: 'border-slate-600/40 bg-slate-700/30 text-slate-400',
  closed: 'border-slate-600/40 bg-slate-700/30 text-slate-400',
  unknown: 'border-slate-700 bg-slate-800/70 text-slate-400',
};

const LABELS = {
  direct_p2p: 'Direct P2P',
  turn_relay: 'TURN Relay',
  in_progress: 'Transferring',
  incoming_offer: 'Incoming Offer',
  awaiting_accept: 'Awaiting Consent',
  awaiting_verification: 'Verifying Hash',
  ready_to_resume: 'Ready to Resume',
};

export function StatusBadge({ status = 'unknown', label, pulse = false }) {
  const key = String(status).toLowerCase();
  const cls = VARIANTS[key] || VARIANTS.unknown;
  const text = label || LABELS[key] || key.replace(/_/g, ' ');

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${cls}`}
    >
      {pulse && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />}
      {text}
    </span>
  );
}
