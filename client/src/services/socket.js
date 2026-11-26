import { io } from 'socket.io-client';

const SOCKET_URL = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

let socketInstance = null;

export function getSignalingSocket() {
  if (!socketInstance) {
    socketInstance = io(SOCKET_URL || undefined, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
  }
  return socketInstance;
}
