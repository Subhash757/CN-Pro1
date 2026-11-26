import React from 'react';
import { Check, ShieldAlert, UserCheck, X } from 'lucide-react';
import { useNetDrop } from '../../context/NetDropContext.jsx';
import { formatShortTime } from '../../utils/formatters.js';

export function ApprovalQueuePanel() {
  const { roomRole, pendingRequests, decideApproval } = useNetDrop();

  if (roomRole !== 'owner' || pendingRequests.length === 0) {
    return null;
  }

  return (
    <div className="nd-card border-amber-500/40 bg-amber-500/5 p-4">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-white">
            Pending Participant Approvals ({pendingRequests.length})
          </h3>
          <p className="text-xs text-slate-400">
            Approve trusted devices before any WebRTC SDP/ICE signaling begins.
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-2.5">
        {pendingRequests.map((req) => (
          <div
            key={req.requestId}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-navy-950/80 px-4 py-3"
          >
            <div className="flex items-center gap-3">
              <UserCheck className="h-4 w-4 text-cyan-400" />
              <div>
                <p className="text-sm font-medium text-white">{req.deviceName}</p>
                <p className="font-mono text-[11px] text-slate-400">
                  {req.peerId} · Requested {formatShortTime(req.requestedAt)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => decideApproval(req.requestId, true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Check className="h-3.5 w-3.5" />
                Approve
              </button>
              <button
                type="button"
                onClick={() => decideApproval(req.requestId, false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
              >
                <X className="h-3.5 w-3.5" />
                Reject
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
