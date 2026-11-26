import { z } from 'zod';

export const roomIdRegex = /^ND-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export const createRoomSchema = z.object({
  roomName: z.string().trim().min(2).max(80).optional(),
  ownerPeerId: z.string().trim().min(6).max(80),
  ownerDeviceName: z.string().trim().min(1).max(60),
  maxParticipants: z.coerce.number().int().min(2).max(4).default(4),
  expiresInMinutes: z.coerce.number().int().min(5).max(1440).default(60),
  requireApproval: z.boolean().default(true),
  maxFileSizeMB: z.coerce.number().int().min(1).max(2048).default(500),
  allowBroadcast: z.boolean().default(true),
  passcode: z.string().max(32).optional().nullable(),
});

export const validateJoinSchema = z.object({
  roomToken: z.string().trim().min(16).max(128),
  passcode: z.string().max(32).optional().nullable(),
});

export const transferMetadataSchema = z
  .object({
    transferId: z.string().trim().min(8).max(80),
    roomId: z.string().trim().toUpperCase().regex(roomIdRegex),
    fileName: z.string().trim().min(1).max(255),
    fileSize: z.number().int().min(0).max(10 * 1024 * 1024 * 1024),
    fileType: z.string().trim().max(120).optional().default('application/octet-stream'),
    fileHash: z.string().trim().regex(/^[a-f0-9]{64}$/i),
    chunkSize: z.number().int().min(4096).max(1048576),
    totalChunks: z.number().int().min(1),
    chunksCompleted: z.number().int().min(0).default(0),
    senderPeerId: z.string().trim().min(6).max(80),
    senderDevice: z.string().trim().min(1).max(60),
    receiverPeerId: z.string().trim().min(6).max(80),
    receiverDevice: z.string().trim().min(1).max(60),
    status: z.enum([
      'pending',
      'in_progress',
      'paused',
      'interrupted',
      'completed',
      'failed',
      'cancelled',
      'rejected',
    ]),
    integrityVerified: z.boolean().optional().default(false),
    resumedCount: z.number().int().min(0).optional().default(0),
    durationMs: z.number().min(0).optional().default(0),
    averageSpeedBps: z.number().min(0).optional().default(0),
    connectionType: z.enum(['direct_p2p', 'turn_relay', 'unknown']).optional().default('unknown'),
    candidateType: z
      .enum(['host', 'srflx', 'prflx', 'relay', 'unknown'])
      .optional()
      .default('unknown'),
    failureReason: z.string().max(300).nullable().optional().default(null),
    startedAt: z.string().datetime().optional(),
    completedAt: z.string().datetime().nullable().optional(),
  })
  .strict(); // Rejects arbitrary extra fields such as fileData or fileBuffer

export const iceServerEntrySchema = z.object({
  urls: z.array(z.string().trim().min(4).max(255)).min(1).max(6),
  username: z.string().max(128).optional().default(''),
  credential: z.string().max(256).optional().default(''),
});

export const updateSettingsSchema = z.object({
  defaultDeviceName: z.string().trim().min(1).max(60).optional(),
  publicBaseUrl: z
    .string()
    .trim()
    .max(255)
    .refine(
      (val) => !val || val.startsWith('http://') || val.startsWith('https://'),
      'publicBaseUrl must start with http:// or https://'
    )
    .optional(),
  iceServers: z.array(iceServerEntrySchema).min(1).max(8).optional(),
  iceTransportPolicy: z.enum(['all', 'relay']).optional(),
  chunkSizeBytes: z.coerce
    .number()
    .int()
    .refine((v) => [16384, 32768, 65536, 131072].includes(v), 'Invalid chunkSizeBytes')
    .optional(),
  highWaterMarkBytes: z.coerce.number().int().min(262144).max(4194304).optional(),
  maxFileSizeMB: z.coerce.number().int().min(1).max(2048).optional(),
  blockExecutables: z.boolean().optional(),
  requireApprovalDefault: z.boolean().optional(),
  defaultRoomExpiryMinutes: z.coerce.number().int().min(5).max(1440).optional(),
});
