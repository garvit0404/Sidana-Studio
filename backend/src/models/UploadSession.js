import mongoose from 'mongoose';

const uploadSessionSchema = new mongoose.Schema({
  uploadId: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },
  event: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Event',
    required: true,
    index: true,
  },
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  filename: {
    type: String,
    required: true,
  },
  originalFilename: {
    type: String,
    required: true,
  },
  sanitizedFilename: {
    type: String,
    required: true,
  },
  mimetype: {
    type: String,
    required: true,
  },
  size: {
    type: Number,
    required: true,
  },
  sha256: {
    type: String,
    index: true,
  },
  chunkSize: {
    type: Number,
    required: true,
    default: 5 * 1024 * 1024, // 5MB chunks
  },
  totalChunks: {
    type: Number,
    required: true,
  },
  chunksReceived: {
    type: [Number],
    default: [],
  },
  bytesReceived: {
    type: Number,
    default: 0,
  },
  tempFilePath: {
    type: String,
  },
  status: {
    type: String,
    enum: ['initiated', 'uploading', 'assembling', 'completed', 'failed', 'cancelled'],
    default: 'initiated',
    index: true,
  },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 24 * 60 * 60 * 1000), // 24-hour expiration
    index: true,
  },
  photo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Photo',
  },
  error: {
    type: String,
  },
  expiresAt: {
    type: Date,
    required: true,
    default: () => new Date(Date.now() + 24 * 60 * 60 * 1000), // 24-hour TTL for abandoned sessions
    index: { expires: 0 },
  },
}, { timestamps: true });

// Compound index for event session lookup
uploadSessionSchema.index({ event: 1, status: 1 });
uploadSessionSchema.index({ event: 1, sha256: 1 });

const UploadSession = mongoose.model('UploadSession', uploadSessionSchema);
export default UploadSession;
