import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  Lock,
  PlusCircle,
  PowerOff,
  Radio,
  Shield,
  Users,
} from 'lucide-react';
import { useNetDrop } from '../context/NetDropContext.jsx';
import { extractApiError } from '../services/api.js';
import { QRCodeDisplay } from '../components/qr/QRCodeDisplay.jsx';
import { ApprovalQueuePanel } from '../components/webrtc/ApprovalQueuePanel.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { ConfirmDialog } from '../components/common/ConfirmDialog.jsx';
import { formatTimestamp } from '../utils/formatters.js';

export function CreateRoomPage() {
  const {
    room,
    roomRole,
    roomToken,
    settings,
    peersList,
    createSharingRoom,
    closeRoomAsOwner,
    addToast,
  } = useNetDrop();

  const [roomName, setRoomName] = useState('');
  const [maxParticipants, setMaxParticipants] = useState(4);
  const [expiresInMinutes, setExpiresInMinutes] = useState(
    settings.defaultRoomExpiryMinutes || 60
  );
  const [requireApproval, setRequireApproval] = useState(
    settings.requireApprovalDefault !== false
  );
  const [maxFileSizeMB, setMaxFileSizeMB] = useState(settings.maxFileSizeMB || 500);
  const [allowBroadcast, setAllowBroadcast] = useState(true);
  const [passcode, setPasscode] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      const res = await createSharingRoom({
        roomName: roomName.trim() || undefined,
        maxParticipants: Number(maxParticipants),
        expiresInMinutes: Number(expiresInMinutes),
        requireApproval,
        maxFileSizeMB: Number(maxFileSizeMB),
        allowBroadcast,
        passcode: passcode.trim() || null,
      });
      addToast({
        type: 'success',
        title: 'Sharing Room Created',
        message: `Room ${res.room.roomId} is active and awaiting peers.`,
      });
    } catch (err) {
      setError(extractApiError(err, 'Failed to create room'));
    } finally {
      setCreating(false);
    }
  };

  const isOwnerOfActiveRoom = room && roomRole === 'owner';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Create Sharing Room</h1>
          <p className="text-sm text-slate-400">
            Generate an authenticated room ID, cryptographic token, and invite QR code.
          </p>
        </div>
        {isOwnerOfActiveRoom && (
          <button
            type="button"
            onClick={() => setConfirmClose(true)}
            className="nd-btn-danger text-xs"
          >
            <PowerOff className="h-4 w-4" />
            Close Active Room
          </button>
        )}
      </div>

      {isOwnerOfActiveRoom ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-6">
            <div className="nd-card p-6">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                    Active Room Session
                  </span>
                  <h2 className="mt-1 text-xl font-bold text-white">{room.roomName}</h2>
                </div>
                <StatusBadge status="connected" label="Host Active" pulse />
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-3">
                  <p className="text-xs text-slate-400">Room ID</p>
                  <p className="mt-1 font-mono font-bold text-cyan-300">{room.roomId}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-3">
                  <p className="text-xs text-slate-400">Capacity</p>
                  <p className="mt-1 font-semibold text-white">
                    {peersList.length + 1} / {room.maxParticipants} Devices
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-3">
                  <p className="text-xs text-slate-400">Host Approval</p>
                  <p className="mt-1 font-semibold text-white">
                    {room.requireApproval ? 'Required' : 'Open with Token'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-navy-950/70 p-3">
                  <p className="text-xs text-slate-400">Expires At</p>
                  <p className="mt-1 text-xs font-medium text-slate-200">
                    {formatTimestamp(room.expiresAt)}
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-slate-800 bg-navy-950/70 p-3">
                <p className="text-xs text-slate-400">Room Security Token (unguessable 192-bit)</p>
                <p className="mt-1 break-all font-mono text-xs text-indigo-300">{roomToken}</p>
              </div>

              <div className="mt-5 flex flex-wrap gap-3">
                <Link to="/transfer" className="nd-btn-primary text-xs">
                  Go to File Transfer <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link to="/connections" className="nd-btn-secondary text-xs">
                  <Radio className="h-3.5 w-3.5 text-cyan-400" />
                  Inspect Connections ({peersList.length})
                </Link>
              </div>
            </div>

            <ApprovalQueuePanel />
          </div>

          <QRCodeDisplay
            roomId={room.roomId}
            roomToken={roomToken}
            configuredBaseUrl={settings.publicBaseUrl}
          />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <form onSubmit={handleCreate} className="nd-card space-y-5 p-6 lg:col-span-2">
            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-200">
                Room Label (optional)
              </label>
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="e.g. Lab Demo Session 01"
                maxLength={80}
                className="nd-input"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Users className="h-3.5 w-3.5 text-indigo-400" />
                  Max Devices (Mesh)
                </label>
                <select
                  value={maxParticipants}
                  onChange={(e) => setMaxParticipants(Number(e.target.value))}
                  className="nd-input"
                >
                  <option value={2}>2 Devices (1-to-1)</option>
                  <option value={3}>3 Devices</option>
                  <option value={4}>4 Devices (Max Mesh)</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-cyan-400" />
                  Room Expiration
                </label>
                <select
                  value={expiresInMinutes}
                  onChange={(e) => setExpiresInMinutes(Number(e.target.value))}
                  className="nd-input"
                >
                  <option value={15}>15 Minutes</option>
                  <option value={30}>30 Minutes</option>
                  <option value={60}>1 Hour</option>
                  <option value={180}>3 Hours</option>
                  <option value={720}>12 Hours</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Shield className="h-3.5 w-3.5 text-emerald-400" />
                  Max File Limit (MB)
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
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-200">
                <Lock className="h-4 w-4 text-violet-400" />
                Optional Room Passcode
              </label>
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Leave blank for token-only access"
                maxLength={32}
                className="nd-input"
              />
            </div>

            <div className="space-y-3 rounded-xl border border-slate-800 bg-navy-950/70 p-4">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={requireApproval}
                  onChange={(e) => setRequireApproval(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-700 bg-navy-900 text-indigo-600"
                />
                <div>
                  <span className="text-sm font-medium text-white">
                    Require Host Approval Before Connecting
                  </span>
                  <p className="text-xs text-slate-400">
                    Recommended: incoming peers wait in an approval queue until you accept them.
                  </p>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={allowBroadcast}
                  onChange={(e) => setAllowBroadcast(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-700 bg-navy-900 text-indigo-600"
                />
                <div>
                  <span className="text-sm font-medium text-white">
                    Allow Group Broadcasts (with recipient consent)
                  </span>
                  <p className="text-xs text-slate-400">
                    Allows sending files to all approved peers simultaneously.
                  </p>
                </div>
              </label>
            </div>

            <button type="submit" disabled={creating} className="nd-btn-primary w-full py-3">
              <PlusCircle className="h-4 w-4" />
              {creating ? 'Generating Cryptographic Room...' : 'Create Secure Sharing Room'}
            </button>
          </form>

          <div className="nd-card space-y-4 p-6">
            <h3 className="text-base font-semibold text-white">Security &amp; Mesh Limits</h3>
            <ul className="space-y-3 text-xs leading-relaxed text-slate-400">
              <li>
                <strong className="text-slate-200">Hashed Tokens:</strong> MongoDB stores only the
                SHA-256 digest of your room token and passcode.
              </li>
              <li>
                <strong className="text-slate-200">Mesh Cap (4 Devices):</strong> Full mesh creates{' '}
                <code>N(N-1)/2</code> peer connections (6 links for 4 peers). Capping at 4 preserves
                client CPU and upload bandwidth.
              </li>
              <li>
                <strong className="text-slate-200">Zero File Storage:</strong> The server only
                relays SDP/ICE signaling packets.
              </li>
            </ul>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmClose}
        title="Close Sharing Room?"
        message="Closing this room disconnects all peer WebRTC DataChannels and invalidates the room token immediately."
        confirmLabel="Close Room"
        onConfirm={() => {
          setConfirmClose(false);
          closeRoomAsOwner();
        }}
        onCancel={() => setConfirmClose(false)}
      />
    </div>
  );
}
