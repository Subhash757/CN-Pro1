import mongoose from 'mongoose';

const transferSchema = new mongoose.Schema(
  {
    transferId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    roomId: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    fileSize: {
      type: Number,
      required: true,
      min: 0,
    },
    fileType: {
      type: String,
      default: 'application/octet-stream',
      maxlength: 120,
    },
    fileHash: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/i,
    },
    chunkSize: {
      type: Number,
      required: true,
      min: 4096,
      max: 1048576,
    },
    totalChunks: {
      type: Number,
      required: true,
      min: 1,
    },
    chunksCompleted: {
      type: Number,
      default: 0,
      min: 0,
    },
    senderPeerId: {
      type: String,
      required: true,
      trim: true,
    },
    senderDevice: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    receiverPeerId: {
      type: String,
      required: true,
      trim: true,
    },
    receiverDevice: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    status: {
      type: String,
      enum: [
        'pending',
        'in_progress',
        'paused',
        'interrupted',
        'completed',
        'failed',
        'cancelled',
        'rejected',
      ],
      default: 'pending',
      index: true,
    },
    integrityVerified: {
      type: Boolean,
      default: false,
    },
    resumedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    durationMs: {
      type: Number,
      default: 0,
      min: 0,
    },
    averageSpeedBps: {
      type: Number,
      default: 0,
      min: 0,
    },
    connectionType: {
      type: String,
      enum: ['direct_p2p', 'turn_relay', 'unknown'],
      default: 'unknown',
    },
    candidateType: {
      type: String,
      enum: ['host', 'srflx', 'prflx', 'relay', 'unknown'],
      default: 'unknown',
    },
    failureReason: {
      type: String,
      default: null,
      maxlength: 300,
    },
    startedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate records for the same transferId -> receiverPeerId pair
transferSchema.index({ transferId: 1, receiverPeerId: 1 }, { unique: true });

export const Transfer = mongoose.model('Transfer', transferSchema);
