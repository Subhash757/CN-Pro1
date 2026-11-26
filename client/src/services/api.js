import axios from 'axios';

const API_BASE = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export const apiClient = axios.create({
  baseURL: `${API_BASE}/api`,
  timeout: 12000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function extractApiError(err, fallback = 'Request failed') {
  return (
    err?.response?.data?.error ||
    err?.response?.data?.details?.[0]?.message ||
    err?.message ||
    fallback
  );
}

export const netdropApi = {
  getHealth: () => apiClient.get('/health').then((r) => r.data),

  createRoom: (payload) => apiClient.post('/rooms', payload).then((r) => r.data),
  getRoom: (roomId) => apiClient.get(`/rooms/${encodeURIComponent(roomId)}`).then((r) => r.data),
  validateRoomJoin: (roomId, payload) =>
    apiClient.post(`/rooms/${encodeURIComponent(roomId)}/validate`, payload).then((r) => r.data),
  closeRoom: (roomId, ownerSecret) =>
    apiClient
      .post(`/rooms/${encodeURIComponent(roomId)}/close`, { ownerSecret })
      .then((r) => r.data),

  listTransfers: (params = {}) => apiClient.get('/transfers', { params }).then((r) => r.data),
  recordTransfer: (payload) => apiClient.post('/transfers', payload).then((r) => r.data),
  deleteTransfer: (id) => apiClient.delete(`/transfers/${encodeURIComponent(id)}`).then((r) => r.data),
  clearTransfers: () => apiClient.delete('/transfers').then((r) => r.data),

  getAnalytics: (days = 14) =>
    apiClient.get('/analytics', { params: { days } }).then((r) => r.data),

  getSettings: () => apiClient.get('/settings').then((r) => r.data),
  updateSettings: (payload) => apiClient.put('/settings', payload).then((r) => r.data),
};
