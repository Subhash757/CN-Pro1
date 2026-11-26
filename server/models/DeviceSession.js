import mongoose from 'mongoose';

const deviceSessionSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    peerId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    socketId: {
      type: String,
      default: null,
    },
    deviceName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    role: {
      type: String,
      enum: ['owner', 'participant'],
      required: true,
    },
    approvalStatus: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'left', 'kicked'],
      default: 'pending',
    },
    userAgentSummary: {
      type: String,
      default: 'Browser Peer',
      maxlength: 120,
    },
    connectedAt: {
      type: Date,
      default: Date.now,
    },
    disconnectedAt: {
      type: Date,
      default: null,
    },
    isOnline: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

deviceSessionSchema.index({ roomId: 1, peerId: 1 }, { unique: true });

export const DeviceSession = mongoose.model('DeviceSession', deviceSessionSchema);
