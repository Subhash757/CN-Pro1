import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Database,
  Globe,
  HardDrive,
  Save,
  Server,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import { useNetDrop } from '../context/NetDropContext.jsx';
import { clearAllNetDropCache, getCacheStats } from '../services/indexedDb.js';
import { extractApiError } from '../services/api.js';
import { ConfirmDialog } from '../components/common/ConfirmDialog.jsx';
import { formatBytes } from '../utils/formatters.js';

export function SettingsPage() {
  const {
    deviceName,
    setDeviceName,
    settings,
    saveSettings,
    transferEngine,
    addToast,
  } = useNetDrop();

  const [deviceDraft, setDeviceDraft] = useState(deviceName);
  const [publicBaseUrl, setPublicBaseUrl] = useState(settings.publicBaseUrl || '');
  const [stunUrlsText, setStunUrlsText] = useState('');
  const [turnUrl, setTurnUrl] = useState('');
  const [turnUsername, setTurnUsername] = useState('');
  const [turnCredential, setTurnCredential] = useState('');
  const [iceTransportPolicy, setIceTransportPolicy] = useState(
    settings.iceTransportPolicy || 'all'
  );
  const [chunkSizeBytes, setChunkSizeBytes] = useState(settings.chunkSizeBytes || 65536);
  const [highWaterMarkBytes, setHighWaterMarkBytes] = useState(
    settings.highWaterMarkBytes || 1048576
  );
  const [maxFileSizeMB, setMaxFileSizeMB] = useState(settings.maxFileSizeMB || 500);
  const [blockExecutables, setBlockExecutables] = useState(
    settings.blockExecutables !== false
  );
  const [requireApprovalDefault, setRequireApprovalDefault] = useState(
    settings.requireApprovalDefault !== false
  );
  const [defaultRoomExpiryMinutes, setDefaultRoomExpiryMinutes] = useState(
    settings.defaultRoomExpiryMinutes || 60
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [cacheStats, setCacheStats] = useState(null);
  const [confirmClearCache, setConfirmClearCache] = useState(false);

  const refreshCacheStats = async () => {
    try {
      const stats = await getCacheStats();
      setCacheStats(stats);
    } catch {
      // IndexedDB unavailable
    }
  };

  useEffect(() => {
    setDeviceDraft(deviceName);
  }, [deviceName]);

  useEffect(() => {
    setPublicBaseUrl(settings.publicBaseUrl || '');
    setIceTransportPolicy(settings.iceTransportPolicy || 'all');
    setChunkSizeBytes(settings.chunkSizeBytes || 65536);
    setHighWaterMarkBytes(settings.highWaterMarkBytes || 1048576);
    setMaxFileSizeMB(settings.maxFileSizeMB || 500);
    setBlockExecutables(settings.blockExecutables !== false);
    setRequireApprovalDefault(settings.requireApprovalDefault !== false);
    setDefaultRoomExpiryMinutes(settings.defaultRoomExpiryMinutes || 60);

    const stuns = [];
    let foundTurn = null;
    for (const srv of settings.iceServers || []) {
      const urls = Array.isArray(srv.urls) ? srv.urls : [srv.urls];
      for (const u of urls) {
        if (String(u).startsWith('turn:') || String(u).startsWith('turns:')) {
          if (!foundTurn) foundTurn = { url: u, username: srv.username || '', credential: srv.credential || '' };
        } else {
          stuns.push(u);
        }
      }
    }
    setStunUrlsText(
      stuns.join(', ') || 'stun:stun.l.google.com:19302, stun:stun1.l.google.com:19302'
    );
    setTurnUrl(foundTurn?.url || '');
    setTurnUsername(foundTurn?.username || '');
    setTurnCredential(foundTurn?.credential || '');
  }, [settings]);

  useEffect(() => {
    refreshCacheStats();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);

    try {
      if (deviceDraft.trim()) {
        setDeviceName(deviceDraft.trim());
      }

      const stunList = stunUrlsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const iceServers = [
        {
          urls:
            stunList.length > 0
              ? stunList
              : ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
          username: '',
          credential: '',
        },
      ];

      if (turnUrl.trim()) {
        iceServers.push({
          urls: [turnUrl.trim()],
          username: turnUsername.trim(),
          credential: turnCredential.trim(),
        });
      }

      if (iceTransportPolicy === 'relay' && !turnUrl.trim()) {
        throw new Error(
          'ICE Transport Policy "relay" requires a configured TURN server URL.'
        );
      }

      await saveSettings({
        defaultDeviceName: deviceDraft.trim() || 'NetDrop Workstation',
        publicBaseUrl: publicBaseUrl.trim(),
        iceServers,
        iceTransportPolicy,
        chunkSizeBytes: Number(chunkSizeBytes),
        highWaterMarkBytes: Number(highWaterMarkBytes),
        maxFileSizeMB: Number(maxFileSizeMB),
        blockExecutables,
        requireApprovalDefault,
        defaultRoomExpiryMinutes: Number(defaultRoomExpiryMinutes),
      });
    } catch (err) {
      setError(extractApiError(err, 'Failed saving settings'));
    } finally {
      setSaving(false);
    }
  };

  const handleClearCache = async () => {
    setConfirmClearCache(false);
    await clearAllNetDropCache();
    await transferEngine.loadStoredTransfers();
    await refreshCacheStats();
    addToast({
      type: 'success',
      title: 'IndexedDB Cache Cleared',
      message: 'All locally cached transfer chunks and resume records were removed.',
    });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Application &amp; Network Settings</h1>
        <p className="text-sm text-slate-400">
          Configure WebRTC STUN/TURN servers, chunking flow control, QR share URL, and security
          policies.
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Identity & QR URL */}
        <section className="nd-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-white">
            <Globe className="h-5 w-5 text-cyan-400" />
            Device Identity &amp; QR Base URL
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Device Display Name
              </label>
              <input
                type="text"
                value={deviceDraft}
                onChange={(e) => setDeviceDraft(e.target.value)}
                maxLength={60}
                className="nd-input"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Public / Reachable HTTPS App URL (for QR Invites)
              </label>
              <input
                type="url"
                value={publicBaseUrl}
                onChange={(e) => setPublicBaseUrl(e.target.value)}
                placeholder="https://192.168.1.25:5173"
                className="nd-input font-mono text-xs"
              />
            </div>
          </div>
          <p className="text-xs text-slate-400">
            Leave blank to default to the current browser origin, or set your reachable LAN/HTTPS
            URL so mobile QR scans connect to the right address instead of <code>localhost</code>.
          </p>
        </section>

        {/* WebRTC ICE / STUN / TURN */}
        <section className="nd-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-white">
            <Server className="h-5 w-5 text-indigo-400" />
            WebRTC ICE, STUN &amp; Optional TURN Relay
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              STUN Server URLs (comma-separated)
            </label>
            <input
              type="text"
              value={stunUrlsText}
              onChange={(e) => setStunUrlsText(e.target.value)}
              className="nd-input font-mono text-xs"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                TURN Server URL (optional)
              </label>
              <input
                type="text"
                value={turnUrl}
                onChange={(e) => setTurnUrl(e.target.value)}
                placeholder="turn:relay.example.com:3478"
                className="nd-input font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                TURN Username
              </label>
              <input
                type="text"
                value={turnUsername}
                onChange={(e) => setTurnUsername(e.target.value)}
                className="nd-input text-xs"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                TURN Credential
              </label>
              <input
                type="password"
                value={turnCredential}
                onChange={(e) => setTurnCredential(e.target.value)}
                className="nd-input text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              ICE Transport Policy
            </label>
            <select
              value={iceTransportPolicy}
              onChange={(e) => setIceTransportPolicy(e.target.value)}
              className="nd-input sm:max-w-md"
            >
              <option value="all">
                all — Prefer direct P2P (host / srflx), fallback to TURN if needed
              </option>
              <option value="relay">
                relay — Force TURN relay only (for strict NAT / Test 10 verification)
              </option>
            </select>
            <p className="mt-1.5 text-xs text-slate-400">
              Note: When TURN relays encrypted DTLS packets across restricted networks, the TURN
              server forwards encrypted transport packets without storing file contents.
            </p>
          </div>
        </section>

        {/* Chunking & Security Policy */}
        <section className="nd-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-white">
            <Sliders className="h-5 w-5 text-violet-400" />
            DataChannel Chunking &amp; Security Policy
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Chunk Size
              </label>
              <select
                value={chunkSizeBytes}
                onChange={(e) => setChunkSizeBytes(Number(e.target.value))}
                className="nd-input"
              >
                <option value={16384}>16 KB (Conservative)</option>
                <option value={32768}>32 KB</option>
                <option value={65536}>64 KB (Recommended)</option>
                <option value={131072}>128 KB (High Throughput)</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Backpressure High-Water
              </label>
              <select
                value={highWaterMarkBytes}
                onChange={(e) => setHighWaterMarkBytes(Number(e.target.value))}
                className="nd-input"
              >
                <option value={262144}>256 KB</option>
                <option value={524288}>512 KB</option>
                <option value={1048576}>1 MB (Recommended)</option>
                <option value={2097152}>2 MB</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Default Max File Size (MB)
              </label>
              <input
                type="number"
                min={1}
                max={2048}
                value={maxFileSizeMB}
                onChange={(e) => setMaxFileSizeMB(Number(e.target.value))}
                className="nd-input"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Default Room Expiry (min)
              </label>
              <input
                type="number"
                min={5}
                max={1440}
                value={defaultRoomExpiryMinutes}
                onChange={(e) => setDefaultRoomExpiryMinutes(Number(e.target.value))}
                className="nd-input"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-800 bg-navy-950/70 p-3.5 text-sm">
              <input
                type="checkbox"
                checked={blockExecutables}
                onChange={(e) => setBlockExecutables(e.target.checked)}
                className="h-4 w-4 rounded border-slate-700 bg-navy-900 text-indigo-600"
              />
              <div>
                <p className="font-medium text-white">Block Executable Extensions</p>
                <p className="text-xs text-slate-400">
                  Rejects .exe, .bat, .ps1, .msi, .sh, .apk etc. before transfer
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-800 bg-navy-950/70 p-3.5 text-sm">
              <input
                type="checkbox"
                checked={requireApprovalDefault}
                onChange={(e) => setRequireApprovalDefault(e.target.checked)}
                className="h-4 w-4 rounded border-slate-700 bg-navy-900 text-indigo-600"
              />
              <div>
                <p className="font-medium text-white">Default Require Host Approval</p>
                <p className="text-xs text-slate-400">
                  Prompt room creator before admitting new joiners
                </p>
              </div>
            </label>
          </div>
        </section>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="nd-btn-primary px-6 py-3">
            <Save className="h-4 w-4" />
            {saving ? 'Saving Settings...' : 'Save Configuration'}
          </button>
        </div>
      </form>

      {/* Local IndexedDB Resume Cache */}
      <section className="nd-card flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
            <HardDrive className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">
              Local IndexedDB Chunk Cache
            </h3>
            <p className="text-xs text-slate-400">
              {cacheStats
                ? `${cacheStats.transferCount} stored transfer state(s) · ${cacheStats.chunkCount} cached chunks (${formatBytes(
                    cacheStats.chunkBytes
                  )}) · ${cacheStats.resumableCount} resumable`
                : 'Inspecting local browser storage...'}
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={refreshCacheStats}
            className="nd-btn-secondary text-xs"
          >
            <Database className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setConfirmClearCache(true)}
            className="nd-btn-danger text-xs"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Cache
          </button>
        </div>
      </section>

      <div className="nd-card flex items-start gap-3 p-4 text-xs text-slate-400">
        <Shield className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <p>
          <strong className="text-slate-200">Browser Security Context Requirement:</strong> Camera
          QR scanning and native <code>crypto.subtle</code> acceleration require HTTPS (or{' '}
          <code>localhost</code>). NetDrop automatically falls back to an RFC FIPS 180-4 Web Worker
          SHA-256 implementation over plain HTTP LAN testing and supports uploading QR PNG images.
        </p>
      </div>

      <ConfirmDialog
        open={confirmClearCache}
        title="Clear IndexedDB Transfer Cache?"
        message="This removes all locally stored partial file chunks and interrupted resume states from this browser. Incomplete transfers will no longer be able to resume."
        confirmLabel="Clear Cache"
        onConfirm={handleClearCache}
        onCancel={() => setConfirmClearCache(false)}
      />
    </div>
  );
}
