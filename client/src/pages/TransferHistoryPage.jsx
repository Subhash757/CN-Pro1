import React, { useCallback, useEffect, useState } from 'react';
import {
  Database,
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { netdropApi } from '../services/api.js';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { EmptyState } from '../components/common/EmptyState.jsx';
import { ConfirmDialog } from '../components/common/ConfirmDialog.jsx';
import { formatBytes, formatDuration, formatSpeed, formatTimestamp } from '../utils/formatters.js';
import { useNetDrop } from '../context/NetDropContext.jsx';

export function TransferHistoryPage() {
  const { addToast } = useNetDrop();
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await netdropApi.listTransfers({
        status: statusFilter,
        search: search.trim() || undefined,
        limit: 150,
      });
      setTransfers(res.transfers || []);
    } catch {
      addToast({ type: 'error', title: 'Error', message: 'Could not load transfer history.' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, addToast]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleDeleteRow = async (id) => {
    try {
      await netdropApi.deleteTransfer(id);
      setTransfers((prev) => prev.filter((item) => item._id !== id));
    } catch {
      addToast({ type: 'error', title: 'Delete Failed', message: 'Unable to delete record.' });
    }
  };

  const handleClearAll = async () => {
    setConfirmClear(false);
    try {
      await netdropApi.clearTransfers();
      setTransfers([]);
      addToast({
        type: 'success',
        title: 'History Cleared',
        message: 'All transfer metadata records removed from MongoDB.',
      });
    } catch {
      addToast({ type: 'error', title: 'Error', message: 'Failed clearing history.' });
    }
  };

  const exportCsv = () => {
    const header = [
      'FileName',
      'SizeBytes',
      'Sender',
      'Receiver',
      'RoomID',
      'Status',
      'DurationMs',
      'AvgSpeedBps',
      'VerifiedSHA256',
      'ConnectionType',
      'StartedAt',
    ];
    const rows = transfers.map((t) => [
      `"${String(t.fileName).replace(/"/g, '""')}"`,
      t.fileSize,
      `"${String(t.senderDevice).replace(/"/g, '""')}"`,
      `"${String(t.receiverDevice).replace(/"/g, '""')}"`,
      t.roomId,
      t.status,
      t.durationMs,
      t.averageSpeedBps,
      t.integrityVerified,
      t.connectionType,
      t.startedAt,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `netdrop-transfer-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Transfer History</h1>
          <p className="text-sm text-slate-400">
            Metadata persisted in MongoDB (no actual file contents are ever stored on the server).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={loadHistory} className="nd-btn-secondary text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {transfers.length > 0 && (
            <>
              <button type="button" onClick={exportCsv} className="nd-btn-secondary text-xs">
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="nd-btn-danger text-xs"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear All
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="nd-card flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search filename, sender, receiver, or room..."
            className="nd-input pl-9"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="nd-input w-auto"
        >
          <option value="all">All Statuses</option>
          <option value="completed">Completed</option>
          <option value="interrupted">Interrupted</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Cancelled</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {/* Table */}
      <div className="nd-card overflow-hidden">
        {transfers.length === 0 && !loading ? (
          <div className="p-6">
            <EmptyState
              icon={Database}
              title="No Transfer Records Found"
              description="Complete or attempt a WebRTC file transfer to populate metadata records in MongoDB."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 bg-navy-950/70 text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">File Name</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3">Sender → Receiver</th>
                  <th className="px-4 py-3">Date &amp; Time</th>
                  <th className="px-4 py-3">Duration / Speed</th>
                  <th className="px-4 py-3">Path</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {transfers.map((item) => (
                  <tr key={item._id} className="hover:bg-navy-850/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="max-w-[200px] truncate font-medium text-white">
                          {item.fileName}
                        </span>
                        {item.integrityVerified && (
                          <ShieldCheck
                            className="h-4 w-4 shrink-0 text-emerald-400"
                            title="SHA-256 verified"
                          />
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-slate-500">{item.roomId}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-300">{formatBytes(item.fileSize)}</td>
                    <td className="px-4 py-3 text-xs text-slate-300">
                      <span className="font-medium text-white">{item.senderDevice}</span>
                      <span className="mx-1.5 text-slate-500">→</span>
                      <span className="font-medium text-cyan-300">{item.receiverDevice}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      {formatTimestamp(item.startedAt)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-300">
                      <div>{formatDuration(item.durationMs)}</div>
                      <div className="text-slate-500">{formatSpeed(item.averageSpeedBps)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.connectionType || 'unknown'} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(item._id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                        title="Delete metadata record"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Clear All Transfer History?"
        message="This deletes all transfer metadata records from MongoDB. Received files already downloaded to your device are unaffected."
        confirmLabel="Clear History"
        onConfirm={handleClearAll}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
