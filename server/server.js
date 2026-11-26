import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { Server as SocketIOServer } from 'socket.io';

import { env } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { generalApiLimiter } from './middleware/rateLimiter.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import roomRoutes from './routes/roomRoutes.js';
import transferRoutes from './routes/transferRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import healthRoutes from './routes/healthRoutes.js';
import { registerSignalingHandlers } from './sockets/signalingHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", 'ws:', 'wss:', 'http:', 'https:', 'blob:'],
          workerSrc: ["'self'", 'blob:'],
          upgradeInsecureRequests: env.sslEnabled ? [] : null,
        },
      },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (env.clientOrigins.includes('*') || env.clientOrigins.includes(origin)) {
          return callback(null, true);
        }
        // Allow local LAN origins during development if configured or localhost variants
        if (
          env.nodeEnv === 'development' &&
          /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i.test(
            origin
          )
        ) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );

  // Strict 64 KB body limit guarantees the signaling server never receives file uploads
  app.use(express.json({ limit: '64kb' }));
  app.use(express.urlencoded({ extended: false, limit: '32kb' }));

  app.use('/api', generalApiLimiter);
  app.use('/api/health', healthRoutes);
  app.use('/api/rooms', roomRoutes);
  app.use('/api/transfers', transferRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/settings', settingsRoutes);

  // Serve compiled frontend if present in production
  const clientDistPath = path.resolve(__dirname, '../client/dist');
  if (env.nodeEnv === 'production' && fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        return next();
      }
      return res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  app.use('/api/*', notFoundHandler);
  app.use(errorHandler);

  return app;
}

export function createHttpOrHttpsServer(app) {
  if (env.sslEnabled && env.sslKeyPath && env.sslCertPath) {
    const key = fs.readFileSync(path.resolve(env.sslKeyPath));
    const cert = fs.readFileSync(path.resolve(env.sslCertPath));
    return { server: https.createServer({ key, cert }, app), protocol: 'https' };
  }
  return { server: http.createServer(app), protocol: 'http' };
}

export function attachSocketIO(server, app = null) {
  const io = new SocketIOServer(server, {
    maxHttpBufferSize: 64 * 1024, // 64 KB signaling payload ceiling — never carries file chunks
    cors: {
      origin: env.nodeEnv === 'development' ? true : env.clientOrigins,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingInterval: 10000,
    pingTimeout: 15000,
  });

  registerSignalingHandlers(io);
  if (app) {
    app.set('io', io);
  }
  return io;
}

async function start() {
  await connectDatabase();
  const app = createApp();
  const { server, protocol } = createHttpOrHttpsServer(app);
  const io = attachSocketIO(server, app);

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `[NetDrop Server] Port ${env.port} is already in use. Stop the other running NetDrop/Node process or change PORT in server/.env.`
      );
      process.exit(1);
    }
    throw err;
  });

  const shutdown = async (signal) => {
    console.log(`[NetDrop Server] Received ${signal}, shutting down cleanly...`);
    io.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(() => resolve()));
    process.exit(0);
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  server.listen(env.port, env.host, () => {
    console.log(
      `[NetDrop Server] Signaling & Metadata server listening on ${protocol}://${env.host}:${env.port}`
    );
  });
}

// Only auto-start when executed directly (allows isolated supertest/unit imports)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  start().catch((err) => {
    console.error('[NetDrop Server] Startup failed:', err);
    process.exit(1);
  });
}
