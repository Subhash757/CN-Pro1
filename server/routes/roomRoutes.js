import { Router } from 'express';
import {
  closeRoom,
  createRoom,
  getRoomInfo,
  validateRoomJoin,
} from '../controllers/roomController.js';
import { createRoomLimiter, joinRoomLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validateRequest.js';
import { createRoomSchema, validateJoinSchema } from '../utils/validators.js';

const router = Router();

router.post('/', createRoomLimiter, validateBody(createRoomSchema), createRoom);
router.get('/:roomId', getRoomInfo);
router.post('/:roomId/validate', joinRoomLimiter, validateBody(validateJoinSchema), validateRoomJoin);
router.post('/:roomId/close', closeRoom);

export default router;
