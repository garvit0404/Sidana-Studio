import mongoose from 'mongoose';

const eventFolderSchema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      index: true,
    },
    studioAdmin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 80,
    },
    nameKey: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    coverPhoto: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Photo',
      default: null,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['active', 'archived', 'deleted'],
      default: 'active',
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
  },
  { timestamps: true }
);

eventFolderSchema.pre('validate', function () {
  if (this.name) {
    this.nameKey = this.name.trim().toLowerCase();
  }
});

// Prevent duplicate active/archived folder names within the same event
eventFolderSchema.index(
  { event: 1, nameKey: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['active', 'archived'] } },
  }
);

const EventFolder = mongoose.model('EventFolder', eventFolderSchema);
export default EventFolder;
