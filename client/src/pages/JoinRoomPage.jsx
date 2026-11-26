import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  KeyRound,
  Laptop,
  LogOut,
  QrCode,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useNetDrop } from '../context/NetDropContext.jsx';
import { netdropApi } from '../services/api.js';

export function JoinRoomPage() {
  const [searchParams] = useSearchParams();
  const {
    deviceName,
    setDeviceName,
    room,
    roomRole,
    joinStatus,
    joinError,
    peersList,
    joinSharingRoom,
    leaveRoom,
  } = useNetDrop();

  const [roomId, setRoomId] = useState(
    () => searchParams.get('roomId')?.toUpperCase().trim() || ''
  );
  const [roomToken, setRoomToken] = useState(() => searchParams.get('token')?.trim() || '');
  const [passcode, setPasscode] = useState('');
  const [deviceDraft, setDeviceDraft] = useState(deviceName);
  const [roomPreview, setRoomPreview] = useState(null);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    const qRoom = searchParams.get('roomId')?.toUpperCase().trim();
    const qToken = searchParams.get('token')?.trim();
    if (qRoom) setRoomId(qRoom);
    if (qToken) setRoomToken(qToken);
  }, [searchParams]);

  useEffect(() => {
    const clean = roomId.toUpperCase().trim();
    if (/^ND-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(clean)) {
      netdropApi
        .getRoom(clean)
        .then((res) => setRoomPreview(res.room))
        .catch(() => setRoomPreview(null));
    } else {
      setRoomPreview(null);
    }
  }, [roomId]);

  const handleJoin = async (e) => {
    e.preventDefault();
    setLocalError('');
    if (!roomId.trim() || !roomToken.trim()) {
      setLocalError('Both Room ID and Security Token are required.');
      return;
    }
    if (deviceDraft.trim()) {
      setDeviceName(deviceDraft.trim());
    }
    try {
      await joinSharingRoom({
        roomId: roomId.trim().toUpperCase(),
        roomToken: roomToken.trim(),
        passcode: passcode.trim() || undefined,
      });
    } catch (err) {
      setLocalError(err.message);
    }
  };

  const activeError = localError || joinError;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Join Sharing Room</h1>
          <p className="text-sm text-slate-400">
            Enter a Room ID and Security Token manually, or scan a QR invite.
          </p>
        </div>
        <Link to="/scan" className="nd-btn-secondary text-xs">
          <QrCode className="h-4 w-4 text-cyan-400" />
          Scan QR Code
        </Link>
      </div>

      {room && joinStatus === 'joined' ? (
        <div className="nd-card space-y-5 border-emerald-500/30 p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Connected to {room.roomName}</h2>
                <p className="font-mono text-xs text-cyan-300">
                  Room ID: {room.roomId} · Role: {roomRole}
                </p>
              </div>
            </div>
            <button type="button" onClick={leaveRoom} className="nd-btn-danger text-xs">
              <LogOut className="h-3.5 w-3.5" />
              Leave Room
            </button>
          </div>

          <p className="text-sm text-slate-300">
            {peersList.length > 0
              ? `${peersList.length} peer(s) discovered in this room. WebRTC DataChannels negotiate directly via ICE.`
              : 'You are in the room. Waiting for other peers to join or complete ICE negotiation.'}
          </p>

          <div className="flex flex-wrap gap-3">
            <Link to="/transfer" className="nd-btn-primary text-xs">
              Open File Transfer <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link to="/chat" className="nd-btn-secondary text-xs">
              Open Live Chat
            </Link>
            <Link to="/connections" className="nd-btn-secondary text-xs">
              Inspect WebRTC Status
            </Link>
          </div>
        </div>
      ) : joinStatus === 'waiting_approval' ? (
        <div className="nd-card space-y-4 border-amber-500/40 p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
            <Clock className="h-7 w-7 animate-pulse" />
          </div>
          <h2 className="text-xl font-bold text-white">Awaiting Host Approval</h2>
          <p className="mx-auto max-w-md text-sm text-slate-300">
            Your device <strong className="text-white">{deviceName}</strong> passed token
            verification for room <span className="font-mono text-cyan-300">{roomId}</span>. The
            host must approve your request before WebRTC signaling starts.
          </p>
          <div className="pt-2">
            <button type="button" onClick={leaveRoom} className="nd-btn-secondary text-xs">
              Cancel Request
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleJoin} className="nd-card space-y-5 p-6">
          {activeError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{activeError}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-200">
                <Users className="h-4 w-4 text-cyan-400" />
                Room ID
              </label>
              <input
                type="text"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value.toUpperCase())}
                placeholder="ND-XXXX-XXXX"
                className="nd-input font-mono uppercase tracking-wider"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-200">
                <Laptop className="h-4 w-4 text-indigo-400" />
                Your Device Name
              </label>
              <input
                type="text"
                value={deviceDraft}
                onChange={(e) => setDeviceDraft(e.target.value)}
                placeholder="e.g. Subhash Laptop"
                maxLength={60}
                className="nd-input"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-200">
              <KeyRound className="h-4 w-4 text-violet-400" />
              Room Security Token
            </label>
            <input
              type="text"
              value={roomToken}
              onChange={(e) => setRoomToken(e.target.value)}
              placeholder="Paste the secure room token from host or QR invite"
              className="nd-input font-mono text-xs"
              required
            />
          </div>

          {(!roomPreview || roomPreview.hasPasscode) && (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-200">
                Room Passcode {roomPreview?.hasPasscode ? '(Required)' : '(If configured)'}
              </label>
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter room passcode if required"
                className="nd-input"
                required={Boolean(roomPreview?.hasPasscode)}
              />
            </div>
          )}

          {roomPreview && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-navy-950/70 px-4 py-3 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Found: <strong className="text-white">{roomPreview.roomName}</strong> (Host:{' '}
                {roomPreview.ownerDeviceName})
              </span>
              <span>
                {roomPreview.activeParticipantCount}/{roomPreview.maxParticipants} Peers ·{' '}
                {roomPreview.status}
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={joinStatus === 'validating'}
            className="nd-btn-primary w-full py-3"
          >
            {joinStatus === 'validating' ? 'Verifying Room Token...' : 'Request Room Access'}
          </button>
        </form>
      )}
    </div>
  );
}
