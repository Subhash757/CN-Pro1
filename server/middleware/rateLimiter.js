import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

export const generalApiLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: env.rateLimitMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many requests from this IP. Please slow down and try again later.',
  },
});

export const createRoomLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.roomCreateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Room creation rate limit exceeded. Please wait before creating another room.',
  },
});

export const joinRoomLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.roomJoinLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many room join attempts. Please verify your room credentials and try again later.',
  },
});
