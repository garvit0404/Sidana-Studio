import mongoose from 'mongoose';

const guestMatchSessionSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  event: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Event',
    required: true,
    index: true,
  },
  selfieEmbedding: {
    type: [Number],
    required: true,
  },
  modelVersion: {
    type: String,
    default: 'face-api-1.7.15-resnet34-v1',
  },
  normMode: {
    type: String,
    enum: ['raw', 'l2_unit'],
    default: 'l2_unit',
  },
  matchedPhotoIds: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Photo',
  }],
  status: {
    type: String,
    enum: ['active', 'expired', 'revoked'],
    default: 'active',
    index: true,
  },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30-day retention
    index: { expires: 0 }, // MongoDB TTL index for automatic physical purge after expiry
  },
}, { timestamps: true });

// Ensure one active match session per user per event
guestMatchSessionSchema.index({ user: 1, event: 1 }, { unique: true });

const GuestMatchSession = mongoose.model('GuestMatchSession', guestMatchSessionSchema);
export default GuestMatchSession;
