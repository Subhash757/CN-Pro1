import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AlertTriangle, Check, Copy, Download, Globe, ShieldCheck } from 'lucide-react';
import {
  buildRoomInviteUrl,
  isHttpsOrigin,
  isLocalhostOrigin,
  resolveShareBaseUrl,
} from '../../utils/urlHelpers.js';

export function QRCodeDisplay({ roomId, roomToken, configuredBaseUrl }) {
  const [customBaseUrl, setCustomBaseUrl] = useState(() =>
    resolveShareBaseUrl(configuredBaseUrl)
  );
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCreds, setCopiedCreds] = useState(false);

  useEffect(() => {
    setCustomBaseUrl(resolveShareBaseUrl(configuredBaseUrl));
  }, [configuredBaseUrl]);

  const inviteUrl = buildRoomInviteUrl(roomId, roomToken, customBaseUrl);
  const isLocal = isLocalhostOrigin(customBaseUrl);
  const isHttps = isHttpsOrigin(customBaseUrl);

  useEffect(() => {
    if (!roomId || !roomToken) return;
    QRCode.toDataURL(inviteUrl, {
      width: 280,
      margin: 2,
      color: {
        dark: '#0b1021',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then(setQrDataUrl)
      .catch((err) => console.error('QR generation failed:', err));
  }, [inviteUrl, roomId, roomToken]);

  const copyText = async (text, setter) => {
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 1800);
    } catch {
      // Clipboard blocked on insecure context
    }
  };

  return (
    <div className="nd-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-white">Room Invite QR Code</h3>
        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          Token Embedded
        </span>
      </div>

      <div className="mt-4 flex flex-col items-center rounded-2xl border border-slate-800 bg-navy-950/80 p-5">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`QR Code for room ${roomId}`}
            className="h-52 w-52 rounded-xl bg-white p-2 shadow-lg"
          />
        ) : (
          <div className="flex h-52 w-52 items-center justify-center rounded-xl bg-slate-900 text-xs text-slate-400">
            Generating QR...
          </div>
        )}

        <div className="mt-4 w-full space-y-2 text-center">
          <p className="font-mono text-lg font-bold tracking-widest text-cyan-300">{roomId}</p>
          <p className="break-all rounded-lg bg-navy-900 px-3 py-1.5 font-mono text-[11px] text-slate-400">
            {inviteUrl}
          </p>
        </div>

        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => copyText(inviteUrl, setCopiedUrl)}
            className="nd-btn-primary text-xs"
          >
            {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedUrl ? 'Invite URL Copied' : 'Copy Invite Link'}
          </button>
          <button
            type="button"
            onClick={() => copyText(`Room ID: ${roomId}\nToken: ${roomToken}`, setCopiedCreds)}
            className="nd-btn-secondary text-xs"
          >
            {copiedCreds ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedCreds ? 'Credentials Copied' : 'Copy Code + Token'}
          </button>
          {qrDataUrl && (
            <a
              href={qrDataUrl}
              download={`NetDrop-${roomId}.png`}
              className="nd-btn-secondary text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Save QR
            </a>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
          <Globe className="h-3.5 w-3.5 text-cyan-400" />
          Reachable App Base URL (for cross-device QR scanning)
        </label>
        <input
          type="url"
          value={customBaseUrl}
          onChange={(e) => setCustomBaseUrl(e.target.value)}
          placeholder="https://192.168.1.25:5173 or https://netdrop.example.com"
          className="nd-input font-mono text-xs"
        />
        {(isLocal || !isHttps) && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              {isLocal ? (
                <p>
                  <strong>Localhost detected:</strong> Another laptop or phone cannot reach{' '}
                  <code>localhost</code>. Replace the URL above with your machine&apos;s reachable
                  LAN IP or public HTTPS domain (configured in Settings or{' '}
                  <code>VITE_PUBLIC_APP_URL</code>).
                </p>
              ) : (
                <p>
                  <strong>HTTP URL detected:</strong> Mobile browsers require a{' '}
                  <strong>Secure Context (HTTPS)</strong> for camera QR scanning and full{' '}
                  <code>crypto.subtle</code> support. Use an HTTPS URL in production or with local
                  TLS certificates.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
