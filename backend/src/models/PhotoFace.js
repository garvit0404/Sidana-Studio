import mongoose from 'mongoose';

const photoFaceSchema = new mongoose.Schema({
  event: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Event',
    required: true,
  },
  photo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Photo',
    required: true,
  },
  embedding: {
    type: [Number],
    required: true,
  },
  boundingBox: {
    x: { type: Number, required: true },
    y: { type: Number, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
  },
  detectionConfidence: {
    type: Number,
    required: true,
  },
  metadata: {
    qualityScore: Number,
    roll: Number,
    pitch: Number,
    yaw: Number,
    modelVersion: String,
    normMode: { type: String, enum: ['raw', 'l2_unit'] },
  },
}, { timestamps: true });

// Compound and lookup indexes for high-throughput event-scoped & versioned matching queries
photoFaceSchema.index({ event: 1, photo: 1 });
photoFaceSchema.index({ event: 1, photo: 1, 'metadata.modelVersion': 1 });
photoFaceSchema.index({ photo: 1 });

const PhotoFace = mongoose.model('PhotoFace', photoFaceSchema);
export default PhotoFace;
