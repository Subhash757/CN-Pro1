export const DANGEROUS_EXTENSIONS = new Set([
  'exe',
  'msi',
  'bat',
  'cmd',
  'com',
  'scr',
  'pif',
  'vbs',
  'vbe',
  'jse',
  'wsf',
  'wsh',
  'ps1',
  'psm1',
  'sh',
  'app',
  'dmg',
  'apk',
  'jar',
  'dll',
  'sys',
]);

export function sanitizeFilename(rawName) {
  if (!rawName || typeof rawName !== 'string') return 'unnamed_file';
  const base = rawName.replace(/\\/g, '/').split('/').pop() || 'unnamed_file';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return cleaned ? cleaned.slice(0, 200) : 'unnamed_file';
}

export function sanitizeDeviceName(rawName, fallback = 'NetDrop Peer') {
  if (!rawName || typeof rawName !== 'string') return fallback;
  const cleaned = rawName
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 60);
  return cleaned || fallback;
}

export function getFileExtension(filename) {
  const clean = sanitizeFilename(filename);
  const idx = clean.lastIndexOf('.');
  if (idx <= 0 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1).toLowerCase();
}

export function validateSelectedFile(file, policy = {}) {
  const maxFileSizeMB = policy.maxFileSizeMB || 500;
  const blockExecutables = policy.blockExecutables !== false;
  const safeName = sanitizeFilename(file.name);
  const ext = getFileExtension(safeName);

  if (file.size === 0) {
    return {
      valid: false,
      safeName,
      reason: `"${safeName}" is empty (0 bytes).`,
    };
  }

  const maxBytes = maxFileSizeMB * 1024 * 1024;
  if (file.size > maxBytes) {
    return {
      valid: false,
      safeName,
      reason: `"${safeName}" exceeds the ${maxFileSizeMB} MB room/policy file limit.`,
    };
  }

  if (blockExecutables && ext && DANGEROUS_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      safeName,
      reason: `Security policy blocks executable/script file ".${ext}" (${safeName}). Adjust in Settings if intentionally testing.`,
    };
  }

  return {
    valid: true,
    safeName,
    ext,
    fileType: file.type || 'application/octet-stream',
  };
}
