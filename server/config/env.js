import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const parseCsv = (value, fallback = []) => {
  if (!value || !value.trim()) return fallback;
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5000),
  host: process.env.HOST || '0.0.0.0',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/netdrop',
  clientOrigins: parseCsv(process.env.CLIENT_ORIGINS, [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]),
  publicAppUrl: (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, ''),
  sslEnabled: process.env.SSL_ENABLED === 'true',
  sslKeyPath: process.env.SSL_KEY_PATH || '',
  sslCertPath: process.env.SSL_CERT_PATH || '',
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 300),
  roomCreateLimitMax: Number(process.env.ROOM_CREATE_LIMIT_MAX || 30),
  roomJoinLimitMax: Number(process.env.ROOM_JOIN_LIMIT_MAX || 60),
  defaultTurnUrl: (process.env.DEFAULT_TURN_URL || '').trim(),
  defaultTurnUsername: (process.env.DEFAULT_TURN_USERNAME || '').trim(),
  defaultTurnCredential: (process.env.DEFAULT_TURN_CREDENTIAL || '').trim(),
};
