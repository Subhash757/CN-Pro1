import path from 'node:path';

export function sanitizeFilename(rawName) {
  if (!rawName || typeof rawName !== 'string') {
    return 'unnamed_file';
  }
  // Extract basename to defeat path traversal attempts (../, ..\, absolute paths)
  const base = path.posix.basename(rawName.replace(/\\/g, '/'));
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim();

  if (!cleaned) {
    return 'unnamed_file';
  }
  return cleaned.slice(0, 200);
}

export function sanitizeDeviceName(rawName, fallback = 'Peer Device') {
  if (!rawName || typeof rawName !== 'string') {
    return fallback;
  }
  const cleaned = rawName
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 60);
  return cleaned || fallback;
}

export function sanitizeRoomName(rawName, fallback = 'NetDrop Secure Room') {
  if (!rawName || typeof rawName !== 'string') {
    return fallback;
  }
  const cleaned = rawName
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}
