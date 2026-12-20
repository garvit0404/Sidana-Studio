import mongoose from 'mongoose';

const eventSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  date: {
    type: Date,
    required: true,
  },
  description: String,
  coverImage: String,
  studioAdmin: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  photoCount: {
    type: Number,
    default: 0,
  },
  processedCount: {
    type: Number,
    default: 0,
  },
  queuedCount: {
    type: Number,
    default: 0,
  },
  processingCount: {
    type: Number,
    default: 0,
  },
  completedCount: {
    type: Number,
    default: 0,
  },
  failedCount: {
    type: Number,
    default: 0,
  },
  status: {
    type: String,
    enum: ['draft', 'processing', 'ready', 'published', 'archived'],
    default: 'draft',
    index: true,
  },
  isPublished: {
    type: Boolean,
    default: false,
    index: true,
  },
  publishedAt: {
    type: Date,
  },
}, { timestamps: true });

// Method to atomically reconcile and repair photo count statistics from actual photo documents
eventSchema.methods.reconcileCounts = async function() {
  const Photo = mongoose.model('Photo');
  const aggregation = await Photo.aggregate([
    { $match: { event: this._id } },
    { $group: { _id: '$status', count: { $sum: 1 } } }
  ]);

  const counts = {
    uploaded: 0,
    queued: 0,
    processing: 0,
    completed: 0,
    failed: 0,
  };

  for (const group of aggregation) {
    if (group._id && counts[group._id] !== undefined) {
      counts[group._id] = group.count;
    }
  }

  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  this.photoCount = total;
  this.queuedCount = counts.queued + counts.uploaded;
  this.processingCount = counts.processing;
  this.completedCount = counts.completed;
  this.processedCount = counts.completed;
  this.failedCount = counts.failed;

  // Determine appropriate lifecycle status
  if (this.isPublished) {
    this.status = 'published';
  } else if (total > 0 && counts.completed === total) {
    this.status = 'ready';
  } else if (counts.processing > 0 || counts.queued > 0) {
    this.status = 'processing';
  } else if (this.status !== 'archived') {
    this.status = total === 0 ? 'draft' : (counts.failed > 0 ? 'processing' : 'ready');
  }

  await this.save();
  return {
    total,
    ...counts,
    status: this.status,
  };
};

const Event = mongoose.model('Event', eventSchema);
export default Event;
