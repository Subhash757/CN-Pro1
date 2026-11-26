import mongoose from 'mongoose';

const roomSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    roomName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    tokenHash: {
      type: String,
      required: true,
      select: false,
    },
    ownerSecretHash: {
      type: String,
      required: true,
      select: false,
    },
    passcodeHash: {
      type: String,
      default: null,
      select: false,
    },
    hasPasscode: {
      type: Boolean,
      default: false,
    },
    ownerPeerId: {
      type: String,
      required: true,
      trim: true,
    },
    ownerDeviceName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    maxParticipants: {
      type: Number,
      default: 4,
      min: 2,
      max: 4,
    },
    requireApproval: {
      type: Boolean,
      default: true,
    },
    maxFileSizeMB: {
      type: Number,
      default: 500,
      min: 1,
      max: 2048,
    },
    allowBroadcast: {
      type: Boolean,
      default: true,
    },
    status: {
      type: String,
      enum: ['active', 'closed', 'expired'],
      default: 'active',
      index: true,
    },
    activeParticipantCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

roomSchema.methods.isExpired = function isExpired() {
  return this.status === 'expired' || Date.now() > this.expiresAt.getTime();
};

export const Room = mongoose.model('Room', roomSchema);
