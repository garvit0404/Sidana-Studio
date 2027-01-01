import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  phone: {
    type: String,
    sparse: true,
    unique: true,
    index: true,
  },
  role: {
    type: String,
    enum: ['admin', 'user'],
    default: 'user',
  },
  isOwner: {
    type: Boolean,
    default: false,
    index: true,
  },
  status: {
    type: String,
    enum: ['active', 'suspended', 'deleted'],
    default: 'active',
    index: true,
  },
  sessionVersion: {
    type: Number,
    default: 0,
  },
  suspendedAt: {
    type: Date,
    default: null,
  },
  suspendedReason: {
    type: String,
    maxlength: 300,
  },
  deletedAt: {
    type: Date,
    default: null,
  },
  lastActivityAt: {
    type: Date,
  },
  isGuest: {
    type: Boolean,
    default: false,
    index: true,
  },
  invitation: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'EventInvitation',
    index: true,
  },
  faceEmbedding: {
    type: [Number],
    default: undefined,
  },
  faceEmbeddingModelVersion: {
    type: String,
    default: undefined,
  },
  faceEmbeddingConsentDate: {
    type: Date,
  },
  faceEmbeddingExpiry: {
    type: Date,
    index: true,
  },
  name: String,
  lastLogin: Date,
}, { timestamps: true });

// Runtime check: biometric embedding is only valid if not expired (30-day retention)
userSchema.methods.isBiometricValid = function () {
  if (!this.faceEmbedding || this.faceEmbedding.length === 0) {
    return false;
  }
  if (this.faceEmbeddingExpiry && this.faceEmbeddingExpiry.getTime() <= Date.now()) {
    return false;
  }
  return true;
};

const User = mongoose.model('User', userSchema);
export default User;
