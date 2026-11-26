import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  ImagePlus,
  QrCode,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { parseInvitePayload } from '../utils/urlHelpers.js';
import { useNetDrop } from '../context/NetDropContext.jsx';

export function QRScannerPage() {
  const navigate = useNavigate();
  const { addToast } = useNetDrop();

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);

  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [manualText, setManualText] = useState('');

  const isSecure = typeof window !== 'undefined' ? window.isSecureContext : true;

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }, []);

  const handleDecodedQr = useCallback(
    (rawValue) => {
      const parsed = parseInvitePayload(rawValue);
      if (!parsed) {
        setCameraError('QR code scanned, but it does not contain a valid NetDrop room invite.');
        return false;
      }
      stopCamera();
      addToast({
        type: 'success',
        title: 'QR Invite Recognized',
        message: `Loaded room ${parsed.roomId}. Redirecting to Join Room...`,
      });
      navigate(
        `/join-room?roomId=${encodeURIComponent(parsed.roomId)}&token=${encodeURIComponent(
          parsed.roomToken
        )}`
      );
      return true;
    },
    [stopCamera, addToast, navigate]
  );

  const scanVideoFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert',
      });
      if (code?.data) {
        if (handleDecodedQr(code.data)) return;
      }
    }
    rafRef.current = requestAnimationFrame(scanVideoFrame);
  }, [handleDecodedQr]);

  const startCamera = useCallback(
    async (deviceIdOverride) => {
      stopCamera();
      setCameraError('');

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Camera API (navigator.mediaDevices.getUserMedia) is unavailable. Browsers disable webcam access outside HTTPS or localhost.'
        );
        return;
      }

      try {
        const constraints = {
          video: deviceIdOverride
            ? { deviceId: { exact: deviceIdOverride } }
            : { facingMode: { ideal: 'environment' } },
          audio: false,
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const enumerated = await navigator.mediaDevices.enumerateDevices();
        setDevices(enumerated.filter((d) => d.kind === 'videoinput'));
        setScanning(true);
        rafRef.current = requestAnimationFrame(scanVideoFrame);
      } catch (err) {
        const msg =
          err?.name === 'NotAllowedError'
            ? 'Camera permission denied. Allow camera access in browser site settings or upload a QR image below.'
            : err?.name === 'NotFoundError'
            ? 'No camera device found on this machine. Use "Upload QR Image" or paste the invite link below.'
            : err?.message || 'Unable to access camera.';
        setCameraError(msg);
      }
    },
    [stopCamera, scanVideoFrame]
  );

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError('');
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imgData.data, imgData.width, imgData.height);
      if (code?.data) {
        handleDecodedQr(code.data);
      } else {
        setCameraError('No QR code could be detected inside the selected image.');
      }
    } catch {
      setCameraError('Failed to decode the uploaded image.');
    }
  };

  const handleManualPaste = (e) => {
    e.preventDefault();
    if (!handleDecodedQr(manualText)) {
      setCameraError('Could not extract roomId and token from the pasted invite URL.');
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">QR Code Room Scanner</h1>
        <p className="text-sm text-slate-400">
          Scan a NetDrop QR invite using your camera, or decode a saved QR image offline.
        </p>
      </div>

      {!isSecure && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold">Non-Secure Context Detected (Plain HTTP)</p>
            <p className="mt-1">
              Modern browsers restrict live camera scanning (<code>getUserMedia</code>) to HTTPS or{' '}
              <code>localhost</code>. To scan from another device, access NetDrop over HTTPS or use
              the QR image upload / manual invite option below.
            </p>
          </div>
        </div>
      )}

      {cameraError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{cameraError}</span>
        </div>
      )}

      <div className="nd-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-cyan-400" />
            <h2 className="text-base font-semibold text-white">Camera Viewfinder</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {devices.length > 1 && (
              <select
                value={selectedDeviceId}
                onChange={(e) => {
                  setSelectedDeviceId(e.target.value);
                  startCamera(e.target.value);
                }}
                className="nd-input w-auto py-1.5 text-xs"
              >
                {devices.map((d, idx) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            )}

            {scanning ? (
              <button type="button" onClick={stopCamera} className="nd-btn-danger text-xs">
                <CameraOff className="h-4 w-4" />
                Stop Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={() => startCamera(selectedDeviceId)}
                className="nd-btn-primary text-xs"
              >
                <Camera className="h-4 w-4" />
                Start Camera Scan
              </button>
            )}
          </div>
        </div>

        <div className="relative mt-4 flex aspect-video items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-navy-950">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`h-full w-full object-cover ${scanning ? 'block' : 'hidden'}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {!scanning && (
            <div className="p-6 text-center">
              <Camera className="mx-auto h-10 w-10 text-slate-600" />
              <p className="mt-3 text-sm text-slate-400">
                Click <strong>Start Camera Scan</strong> and point at a NetDrop room QR code.
              </p>
            </div>
          )}

          {scanning && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-48 w-48 rounded-2xl border-2 border-cyan-400/80 shadow-[0_0_0_9999px_rgba(6,9,19,0.45)]" />
            </div>
          )}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="nd-btn-secondary cursor-pointer justify-center text-xs">
            <ImagePlus className="h-4 w-4 text-violet-400" />
            Upload QR PNG/JPG Image
            <input
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
          </label>

          <form onSubmit={handleManualPaste} className="flex gap-2">
            <input
              type="text"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Or paste invite URL..."
              className="nd-input py-2 text-xs"
            />
            <button type="submit" className="nd-btn-secondary shrink-0 px-3 text-xs">
              <RefreshCw className="h-3.5 w-3.5" />
              Parse
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
