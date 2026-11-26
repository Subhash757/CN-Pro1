export function isLocalhostOrigin(urlString) {
  if (!urlString) return false;
  try {
    const parsed = new URL(urlString);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1'
    );
  } catch {
    return false;
  }
}

export function isHttpsOrigin(urlString) {
  if (!urlString) return false;
  try {
    return new URL(urlString).protocol === 'https:';
  } catch {
    return false;
  }
}

export function resolveShareBaseUrl(configuredPublicUrl) {
  const envUrl = (import.meta.env.VITE_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  const settingUrl = (configuredPublicUrl || '').trim().replace(/\/+$/, '');
  if (settingUrl) return settingUrl;
  if (envUrl) return envUrl;
  if (typeof window !== 'undefined') return window.location.origin;
  return '';
}

export function buildRoomInviteUrl(roomId, roomToken, baseUrl) {
  const cleanBase = (baseUrl || '').replace(/\/+$/, '');
  const params = new URLSearchParams({
    roomId: roomId || '',
    token: roomToken || '',
  });
  return `${cleanBase}/join-room?${params.toString()}`;
}

export function parseInvitePayload(rawText) {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return null;

  // Support full URL invites (https://host/join-room?roomId=...&token=...)
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      const roomId = parsed.searchParams.get('roomId')?.toUpperCase().trim() || '';
      const token = parsed.searchParams.get('token')?.trim() || '';
      if (roomId && token) {
        return { roomId, roomToken: token };
      }
    } catch {
      return null;
    }
  }

  // Support JSON payload fallback
  if (trimmed.startsWith('{')) {
    try {
      const obj = JSON.parse(trimmed);
      if (obj.roomId && (obj.roomToken || obj.token)) {
        return {
          roomId: String(obj.roomId).toUpperCase().trim(),
          roomToken: String(obj.roomToken || obj.token).trim(),
        };
      }
    } catch {
      return null;
    }
  }

  // Support pipe/colon compact format: ND-XXXX-XXXX|TOKEN
  if (trimmed.includes('|')) {
    const [roomId, token] = trimmed.split('|');
    if (roomId && token) {
      return { roomId: roomId.toUpperCase().trim(), roomToken: token.trim() };
    }
  }

  return null;
}
