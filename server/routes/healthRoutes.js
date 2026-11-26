import { Router } from 'express';
import { getDatabaseStatus } from '../config/db.js';
import { getActiveRoomCount } from '../sockets/signalingHandler.js';

const router = Router();

router.get('/', (_req, res) => {
  res.json({
    success: true,
    service: 'NetDrop Signaling & Metadata Server',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    database: getDatabaseStatus(),
    activeSignalingRooms: getActiveRoomCount(),
  });
});

export default router;
