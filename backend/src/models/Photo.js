import mongoose from 'mongoose';

const photoSchema = new mongoose.Schema({
  event: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Event',
    required: true,
  },
  folder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'EventFolder',
    default: null,
    index: true,
  },
  displayName: {
    type: String,
    trim: true,
    maxlength: 180,
  },
  originalPath: String,
  thumbnailPath: String,
  previewPath: String,
  storageKey: {
    type: String,
    index: true,
  },
  thumbnailKey: String,
  previewKey: String,
  facesCount: {
    type: Number,
    default: 0,
  },
  status: {
    type: String,
    enum: ['uploaded', 'queued', 'processing', 'completed', 'failed'],
    default: 'uploaded',
    index: true,
  },
  processingError: {
    type: String,
  },
  processingAttempts: {
    type: Number,
    default: 0,
  },
  processingStartedAt: {
    type: Date,
  },
  processedAt: {
    type: Date,
  },
  processingTimeMs: {
    type: Number,
  },
  isDeleted: {
    type: Boolean,
    default: false,
    index: true,
  },
  deletedAt: {
    type: Date,
    default: null,
  },
  deletedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  uploadSession: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'UploadSession',
  },
  // Legacy embedded faces array maintained for graceful backwards migration
  faces: [{
    embedding: [Number],
    box: {
      x: Number,
      y: Number,
      width: Number,
      height: Number,
    },
    confidence: Number,
  }],
  metadata: {
    size: Number,
    mimetype: String,
    width: Number,
    height: Number,
    sha256: String,
  },
}, { timestamps: true });

// Event-based isolation index & deduplication indexes
photoSchema.index({ event: 1, 'metadata.sha256': 1 });
photoSchema.index({ event: 1, status: 1 });
photoSchema.index({ event: 1, folder: 1, isDeleted: 1 });

const Photo = mongoose.model('Photo', photoSchema);
export default Photo;
