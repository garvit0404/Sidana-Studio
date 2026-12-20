import mongoose from 'mongoose';
import crypto from 'crypto';

const defaultHashPin = (pin = '123456') => {
  const secret = process.env.PIN_SECRET;
  if (!secret) {
    throw new Error('PIN_SECRET is not configured.');
  }
  return crypto.createHmac('sha256', secret).update(String(pin).trim()).digest('hex');
};

const eventInvitationSchema = new mongoose.Schema({
  event: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Event',
    required: true,
    index: true,
  },
  tokenHash: {
    type: String,
    required: true,
    index: true,
  },
  code: {
    type: String,
    required: true,
    uppercase: true,
    trim: true,
    index: true,
  },
  pinHash: {
    type: String,
    required: true,
    default: () => defaultHashPin('123456'),
  },
  pinType: {
    type: String,
    enum: ['numeric', 'alphanumeric'],
    default: 'numeric',
  },
  phone: {
    type: String,
    trim: true,
    index: true,
  },
  guestName: {
    type: String,
    trim: true,
  },
  role: {
    type: String,
    enum: ['guest', 'vip', 'family', 'photographer'],
    default: 'guest',
  },
  maxUses: {
    type: Number,
    default: 1,
  },
  usedCount: {
    type: Number,
    default: 0,
  },
  expiresAt: {
    type: Date,
  },
  revoked: {
    type: Boolean,
    default: false,
    index: true,
  },
  revokedAt: {
    type: Date,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  failedAttempts: {
    type: Number,
    default: 0,
  },
  lockoutUntil: {
    type: Date,
    default: null,
  },
  accessLogs: [
    {
      timestamp: { type: Date, default: Date.now },
      ipHash: { type: String, required: true },
      userAgent: { type: String, default: 'Unknown' },
      success: { type: Boolean, required: true },
      reason: { type: String },
    },
  ],
}, { timestamps: true });

// Keyed hashing helpers
eventInvitationSchema.statics.hashToken = function (token) {
  if (!token) return '';
  return crypto.createHash('sha256').update(token.trim()).digest('hex');
};

eventInvitationSchema.statics.hashPin = function (pin) {
  if (!pin) return '';
  const secret = process.env.PIN_SECRET;
  if (!secret) {
    throw new Error('PIN_SECRET is not configured.');
  }
  return crypto.createHmac('sha256', secret).update(pin.trim()).digest('hex');
};

eventInvitationSchema.statics.generateToken = function () {
  return crypto.randomBytes(24).toString('base64url');
};

eventInvitationSchema.statics.generatePin = function (length = 6, alphanumeric = false) {
  if (alphanumeric) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let result = '';
    for (let i = 0; i < (length || 8); i++) {
      result += chars.charAt(crypto.randomInt(0, chars.length));
    }
    return result;
  }
  return crypto.randomInt(100000, 1000000).toString();
};

eventInvitationSchema.methods.verifyPin = function (candidatePin) {
  if (!candidatePin || !this.pinHash) return false;
  const candidateHash = eventInvitationSchema.statics.hashPin(candidatePin);
  const bufA = Buffer.from(candidateHash, 'hex');
  const bufB = Buffer.from(this.pinHash, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

// Compound index to ensure uniqueness of invite code per event
eventInvitationSchema.index({ event: 1, code: 1 }, { unique: true });

const EventInvitation = mongoose.model('EventInvitation', eventInvitationSchema);
export default EventInvitation;
