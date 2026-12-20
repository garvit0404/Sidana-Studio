import mongoose from 'mongoose';

const consentRecordSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  event: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Event',
    index: true,
  },
  consentGiven: {
    type: Boolean,
    required: true,
  },
  consentType: {
    type: String,
    enum: ['biometric_face_matching', 'terms_of_service', 'photo_download'],
    default: 'biometric_face_matching',
  },
  policyVersion: {
    type: String,
    default: 'v1.0',
  },
  ipAddress: String,
  userAgent: String,
  consentDate: {
    type: Date,
    default: Date.now,
  },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30-day retention
    index: true,
  },
  revoked: {
    type: Boolean,
    default: false,
    index: true,
  },
  revokedAt: {
    type: Date,
  },
}, { timestamps: true });

const ConsentRecord = mongoose.model('ConsentRecord', consentRecordSchema);
export default ConsentRecord;
