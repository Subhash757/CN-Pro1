import mongoose from 'mongoose';

const iceServerSchema = new mongoose.Schema(
  {
    urls: {
      type: [String],
      required: true,
    },
    username: {
      type: String,
      default: '',
    },
    credential: {
      type: String,
      default: '',
    },
  },
  { _id: false }
);

const settingsSchema = new mongoose.Schema(
  {
    profileKey: {
      type: String,
      required: true,
      unique: true,
      default: 'default',
    },
    defaultDeviceName: {
      type: String,
      default: 'NetDrop Workstation',
      maxlength: 60,
    },
    publicBaseUrl: {
      type: String,
      default: '',
      maxlength: 255,
    },
    iceServers: {
      type: [iceServerSchema],
      default: [
        {
          urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
          username: '',
          credential: '',
        },
      ],
    },
    iceTransportPolicy: {
      type: String,
      enum: ['all', 'relay'],
      default: 'all',
    },
    chunkSizeBytes: {
      type: Number,
      default: 65536,
      enum: [16384, 32768, 65536, 131072],
    },
    highWaterMarkBytes: {
      type: Number,
      default: 1048576,
      min: 262144,
      max: 4194304,
    },
    maxFileSizeMB: {
      type: Number,
      default: 500,
      min: 1,
      max: 2048,
    },
    blockExecutables: {
      type: Boolean,
      default: true,
    },
    requireApprovalDefault: {
      type: Boolean,
      default: true,
    },
    defaultRoomExpiryMinutes: {
      type: Number,
      default: 60,
      min: 5,
      max: 1440,
    },
  },
  {
    timestamps: true,
  }
);

export const Settings = mongoose.model('Settings', settingsSchema);
