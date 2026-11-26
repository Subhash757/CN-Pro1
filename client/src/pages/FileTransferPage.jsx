import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Download,
  File as FileIcon,
  FolderUp,
  Pause,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useNetDrop } from '../context/NetDropContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { EmptyState } from '../components/common/EmptyState.jsx';
import { ConfirmDialog } from '../components/common/ConfirmDialog.jsx';
import { formatHashPreview } from '../webrtc/hashWorkerClient.js';
import { validateSelectedFile } from '../utils/fileValidation.js';
import { formatBytes, formatEta, formatSpeed } from '../utils/formatters.js';

export function FileTransferPage() {
  const {
    room,
    settings,
    openChannelPeers,
    transfers,
    transferEngine,
    addToast,
  } = useNetDrop();

  const fileInputRef = useRef(null);
  const reselectInputRef = useRef(null);

  const [selectedFiles, setSelectedFiles] = useState([]);
  const [validationErrors, setValidationErrors] = useState([]);
  const [targetMode, setTargetMode] = useState('single'); // 'single' | 'broadcast'
  const [selectedPeerId, setSelectedPeerId] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [reselectTargetKey, setReselectTargetKey] = useState(null);
  const [reselectProgress, setReselectProgress] = useState(0);
  const [cancelTargetKey, setCancelTargetKey] = useState(null);

  const activeTargetPeers = useMemo(() => {
    if (openChannelPeers.length === 0) return [];
    if (targetMode === 'broadcast' && room?.allowBroadcast !== false) {
      return openChannelPeers;
    }
    const chosen =
      openChannelPeers.find((p) => p.peerId === selectedPeerId) || openChannelPeers[0];
    return chosen ? [chosen] : [];
  }, [openChannelPeers, targetMode, selectedPeerId, room]);

  const effectivePolicy = useMemo(
    () => ({
      maxFileSizeMB: Math.min(
        settings.maxFileSizeMB || 500,
        room?.maxFileSizeMB || settings.maxFileSizeMB || 500
      ),
      blockExecutables: settings.blockExecutables !== false,
    }),
    [settings, room]
  );

  const handleFilesChosen = (fileList) => {
    const incomingFiles = Array.from(fileList || []);
    const accepted = [];
    const errors = [];

    for (const file of incomingFiles) {
      const check = validateSelectedFile(file, effectivePolicy);
      if (check.valid) {
        accepted.push({
          id: `${file.name}-${file.size}-${file.lastModified}`,
          file,
          safeName: check.safeName,
          fileType: check.fileType,
        });
      } else {
        errors.push(check.reason);
      }
    }

    setValidationErrors(errors);
    if (accepted.length > 0) {
      setSelectedFiles((prev) => {
        const existingIds = new Set(prev.map((x) => x.id));
        return [...prev, ...accepted.filter((x) => !existingIds.has(x.id))];
      });
    }
  };

  const handleSendSelected = async () => {
    if (selectedFiles.length === 0 || activeTargetPeers.length === 0) return;
    const filesToSend = selectedFiles.map((item) => item.file);
    setSelectedFiles([]);
    setValidationErrors([]);

    await transferEngine.enqueueFilesForPeers(filesToSend, activeTargetPeers);
    addToast({
      type: 'info',
      title: 'File Offer Dispatched',
      message: `Computing SHA-256 & awaiting recipient acceptance (${activeTargetPeers.length} peer${
        activeTargetPeers.length > 1 ? 's' : ''
      }).`,
    });
  };

  const handleResumeClick = async (item) => {
    try {
      await transferEngine.resumeTransfer(item.storageKey);
      addToast({
        type: 'info',
        title: 'Resuming Transfer',
        message: `Synchronizing missing chunks for "${item.fileName}".`,
      });
    } catch (err) {
      if (err.message === 'RESELECT_REQUIRED') {
        setReselectTargetKey(item.storageKey);
        reselectInputRef.current?.click();
      } else {
        addToast({ type: 'error', title: 'Resume Error', message: err.message });
      }
    }
  };

  const handleReselectFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !reselectTargetKey) return;

    const targetKey = reselectTargetKey;
    setReselectProgress(1);
    try {
      await transferEngine.reselectFileAndResume(targetKey, file, (pct) =>
        setReselectProgress(pct)
      );
      addToast({
        type: 'success',
        title: 'SHA-256 Verified & Resumed',
        message: 'Original file matched! Sending only missing chunks.',
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Reselection Check Failed',
        message: err.message,
      });
    } finally {
      setReselectTargetKey(null);
      setReselectProgress(0);
    }
  };

  const incomingOffers = transfers.incoming.filter((t) => t.status === 'incoming_offer');
  const activeOrCompletedIncoming = transfers.incoming.filter(
    (t) => t.status !== 'incoming_offer'
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Direct P2P File Transfer</h1>
          <p className="text-sm text-slate-400">
            Chunked WebRTC streaming ({formatBytes(settings.chunkSizeBytes || 65536, 0)} chunks)
            with per-chunk SHA-256 integrity &amp; IndexedDB resume.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            status={openChannelPeers.length > 0 ? 'open' : 'disconnected'}
            label={`${openChannelPeers.length} DataChannel${
              openChannelPeers.length === 1 ? '' : 's'
            } Ready`}
            pulse={openChannelPeers.length > 0}
          />
        </div>
      </div>

      {/* Hidden input for interrupted file reselection */}
      <input
        ref={reselectInputRef}
        type="file"
        onChange={handleReselectFileChange}
        className="hidden"
      />

      {/* Incoming File Offers Banner */}
      {incomingOffers.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-cyan-300">
            Incoming File Offers ({incomingOffers.length})
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {incomingOffers.map((offer) => (
              <div
                key={offer.storageKey}
                className="nd-card border-cyan-500/40 bg-cyan-500/5 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-white">{offer.fileName}</p>
                    <p className="mt-0.5 text-xs text-slate-300">
                      From <strong>{offer.senderDevice}</strong> · {formatBytes(offer.fileSize)} ·{' '}
                      {offer.totalChunks} chunks
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-slate-400">
                      SHA-256: {formatHashPreview(offer.fileHash)}
                    </p>
                    {offer.chunksCompleted > 0 && (
                      <p className="mt-1 text-xs font-medium text-emerald-300">
                        {offer.chunksCompleted}/{offer.totalChunks} chunks already cached in
                        IndexedDB — will resume!
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => transferEngine.acceptIncomingTransfer(offer.storageKey)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    <Check className="h-4 w-4" />
                    Accept File
                  </button>
                  <button
                    type="button"
                    onClick={() => transferEngine.rejectIncomingTransfer(offer.storageKey)}
                    className="nd-btn-danger flex-1 py-2 text-xs"
                  >
                    <X className="h-4 w-4" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sender Panel */}
      <section className="nd-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Send Files Peer-to-Peer</h2>
            <p className="text-xs text-slate-400">
              Max file size: {effectivePolicy.maxFileSizeMB} MB · Executables blocked:{' '}
              {effectivePolicy.blockExecutables ? 'Yes' : 'No'}
            </p>
          </div>

          {openChannelPeers.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-800 bg-navy-950 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setTargetMode('single')}
                  className={`rounded-lg px-3 py-1.5 font-medium transition ${
                    targetMode === 'single'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Single Device
                </button>
                {room?.allowBroadcast !== false && openChannelPeers.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setTargetMode('broadcast')}
                    className={`rounded-lg px-3 py-1.5 font-medium transition ${
                      targetMode === 'broadcast'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    All Approved ({openChannelPeers.length})
                  </button>
                )}
              </div>

              {targetMode === 'single' && (
                <select
                  value={activeTargetPeers[0]?.peerId || ''}
                  onChange={(e) => setSelectedPeerId(e.target.value)}
                  className="nd-input w-auto py-1.5 text-xs"
                >
                  {openChannelPeers.map((peer) => (
                    <option key={peer.peerId} value={peer.peerId}>
                      {peer.deviceName} ({peer.candidateType})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        {openChannelPeers.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No Open WebRTC DataChannel"
            description="Connect to at least one peer in a sharing room before sending files directly."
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
          <>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleFilesChosen(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition ${
                dragOver
                  ? 'border-cyan-400 bg-cyan-500/10'
                  : 'border-slate-700 bg-navy-950/60 hover:border-indigo-500/60'
              }`}
            >
              <UploadCloud className="mx-auto h-10 w-10 text-indigo-400" />
              <p className="mt-3 text-sm font-semibold text-white">
                Drag and drop files here, or click to browse
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Supports multiple files · Files stay in your browser and stream directly to{' '}
                {activeTargetPeers.map((p) => p.deviceName).join(', ')}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={(e) => {
                  handleFilesChosen(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>

            {validationErrors.length > 0 && (
              <div className="space-y-1 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                {validationErrors.map((err, i) => (
                  <p key={i} className="flex items-center gap-2">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {err}
                  </p>
                ))}
              </div>
            )}

            {selectedFiles.length > 0 && (
              <div className="space-y-3">
                <div className="space-y-2">
                  {selectedFiles.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-navy-950/70 px-4 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <FileIcon className="h-4 w-4 shrink-0 text-cyan-400" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">{item.safeName}</p>
                          <p className="text-xs text-slate-400">
                            {formatBytes(item.file.size)} · {item.fileType}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedFiles((prev) => prev.filter((x) => x.id !== item.id))
                        }
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedFiles([])}
                    className="nd-btn-secondary text-xs"
                  >
                    Clear Selection
                  </button>
                  <button
                    type="button"
                    onClick={handleSendSelected}
                    className="nd-btn-primary text-xs"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send {selectedFiles.length} File{selectedFiles.length > 1 ? 's' : ''} Direct P2P
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Active & Resumable Transfers Lists */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Outgoing Transfers */}
        <section className="nd-card p-5 space-y-4">
          <h2 className="text-base font-semibold text-white">
            Outgoing Transfers ({transfers.outgoing.length})
          </h2>

          {transfers.outgoing.length === 0 ? (
            <EmptyState
              icon={FolderUp}
              title="No Outgoing Transfers"
              description="Files you send over WebRTC DataChannels will display chunk progress, speed, and ACK status here."
            />
          ) : (
            <div className="space-y-3">
              {transfers.outgoing.map((item) => {
                const isActive = item.status === 'in_progress';
                const canPause = isActive;
                const canResume = ['paused', 'interrupted', 'ready_to_resume'].includes(
                  item.status
                );
                const canCancel = ['hashing', 'awaiting_accept', 'in_progress', 'paused', 'interrupted'].includes(
                  item.status
                );
                const needsReselect = canResume && !item.hasFileHandle;

                return (
                  <div
                    key={item.storageKey}
                    className="rounded-xl border border-slate-800 bg-navy-950/75 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{item.fileName}</p>
                        <p className="text-xs text-slate-400">
                          To <strong>{item.receiverDevice}</strong> · {formatBytes(item.fileSize)} ·{' '}
                          {item.chunksCompleted}/{item.totalChunks} chunks
                        </p>
                      </div>
                      <StatusBadge status={item.status} pulse={isActive} />
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-xs text-slate-300">
                        <span>
                          {item.status === 'hashing'
                            ? `Hashing SHA-256: ${item.hashProgress || 0}%`
                            : `${item.progress || 0}% acknowledged`}
                        </span>
                        <span>
                          {isActive
                            ? `${formatSpeed(item.speedBps)} · ETA ${formatEta(
                                item.fileSize - (item.bytesSent || 0),
                                item.speedBps
                              )}`
                            : item.status === 'completed'
                            ? `Avg ${formatSpeed(item.averageSpeedBps)}`
                            : ''}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full transition-all duration-200 ${
                            item.status === 'completed'
                              ? 'bg-emerald-500'
                              : item.status === 'interrupted' || item.status === 'failed'
                              ? 'bg-amber-500'
                              : 'bg-gradient-to-r from-blue-500 to-violet-500'
                          }`}
                          style={{
                            width: `${
                              item.status === 'hashing'
                                ? item.hashProgress || 0
                                : item.progress || 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>

                    {item.fileHash && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span className="font-mono">
                          SHA-256: {formatHashPreview(item.fileHash)}
                        </span>
                        {item.integrityVerified && (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Receiver Hash Verified
                          </span>
                        )}
                      </div>
                    )}

                    {item.failureReason && (
                      <p className="text-xs text-amber-300">{item.failureReason}</p>
                    )}

                    {needsReselect && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                        Original file handle unavailable after disconnect/reload. Reselect{' '}
                        <strong>{item.fileName}</strong> to verify SHA-256 and resume remaining
                        chunks.
                        {reselectTargetKey === item.storageKey && reselectProgress > 0 && (
                          <span className="ml-2 font-semibold">
                            Verifying ({reselectProgress}%)...
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap justify-end gap-2">
                      {canPause && (
                        <button
                          type="button"
                          onClick={() => transferEngine.pauseTransfer(item.storageKey)}
                          className="nd-btn-secondary px-2.5 py-1 text-xs"
                        >
                          <Pause className="h-3.5 w-3.5" />
                          Pause
                        </button>
                      )}
                      {canResume && (
                        <button
                          type="button"
                          onClick={() => handleResumeClick(item)}
                          className="nd-btn-primary px-2.5 py-1 text-xs"
                        >
                          {needsReselect ? (
                            <RefreshCw className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          {needsReselect ? 'Reselect File & Resume' : 'Resume'}
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => setCancelTargetKey(item.storageKey)}
                          className="nd-btn-danger px-2.5 py-1 text-xs"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      )}
                      {!canCancel && (
                        <button
                          type="button"
                          onClick={() => transferEngine.removeTransferRecord(item.storageKey)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-slate-300"
                          title="Dismiss from list"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Incoming Transfers */}
        <section className="nd-card p-5 space-y-4">
          <h2 className="text-base font-semibold text-white">
            Incoming Transfers ({activeOrCompletedIncoming.length})
          </h2>

          {activeOrCompletedIncoming.length === 0 ? (
            <EmptyState
              icon={Download}
              title="No Received Files Yet"
              description="Accepted files stream directly into IndexedDB chunks, verify SHA-256 checksums, and unlock a secure download button."
            />
          ) : (
            <div className="space-y-3">
              {activeOrCompletedIncoming.map((item) => {
                const isActive = item.status === 'in_progress';
                return (
                  <div
                    key={item.storageKey}
                    className="rounded-xl border border-slate-800 bg-navy-950/75 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{item.fileName}</p>
                        <p className="text-xs text-slate-400">
                          From <strong>{item.senderDevice}</strong> · {formatBytes(item.fileSize)} ·{' '}
                          {item.chunksCompleted}/{item.totalChunks} chunks
                        </p>
                      </div>
                      <StatusBadge status={item.status} pulse={isActive} />
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-xs text-slate-300">
                        <span>{item.progress || 0}% received</span>
                        <span>
                          {isActive
                            ? `${formatSpeed(item.speedBps)} · ETA ${formatEta(
                                item.fileSize - (item.bytesReceived || 0),
                                item.speedBps
                              )}`
                            : item.status === 'completed'
                            ? `Avg ${formatSpeed(item.averageSpeedBps)}`
                            : ''}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full transition-all duration-200 ${
                            item.status === 'completed'
                              ? 'bg-emerald-500'
                              : item.status === 'interrupted'
                              ? 'bg-amber-500'
                              : 'bg-gradient-to-r from-cyan-500 to-blue-500'
                          }`}
                          style={{ width: `${item.progress || 0}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="font-mono">
                        Expected SHA-256: {formatHashPreview(item.fileHash)}
                      </span>
                      {item.integrityVerified && (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          SHA-256 Verified
                        </span>
                      )}
                    </div>

                    {item.failureReason && (
                      <p className="text-xs text-amber-300">{item.failureReason}</p>
                    )}

                    <div className="flex flex-wrap justify-end gap-2">
                      {isActive && (
                        <button
                          type="button"
                          onClick={() => transferEngine.pauseTransfer(item.storageKey)}
                          className="nd-btn-secondary px-2.5 py-1 text-xs"
                        >
                          <Pause className="h-3.5 w-3.5" />
                          Pause
                        </button>
                      )}
                      {item.status === 'paused' && (
                        <button
                          type="button"
                          onClick={() => transferEngine.resumeTransfer(item.storageKey)}
                          className="nd-btn-primary px-2.5 py-1 text-xs"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Resume
                        </button>
                      )}
                      {item.status === 'completed' && item.downloadUrl && (
                        <a
                          href={item.downloadUrl}
                          download={item.fileName}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download File
                        </a>
                      )}
                      {['in_progress', 'paused', 'interrupted'].includes(item.status) ? (
                        <button
                          type="button"
                          onClick={() => setCancelTargetKey(item.storageKey)}
                          className="nd-btn-danger px-2.5 py-1 text-xs"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => transferEngine.removeTransferRecord(item.storageKey)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-slate-300"
                          title="Dismiss from list"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(cancelTargetKey)}
        title="Cancel File Transfer?"
        message="Cancelling stops the WebRTC chunk transfer and removes any incomplete chunks cached in IndexedDB for this transfer."
        confirmLabel="Cancel Transfer"
        onConfirm={() => {
          if (cancelTargetKey) transferEngine.cancelTransfer(cancelTargetKey);
          setCancelTargetKey(null);
        }}
        onCancel={() => setCancelTargetKey(null)}
      />
    </div>
  );
}
