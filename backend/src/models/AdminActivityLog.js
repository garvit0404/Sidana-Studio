import mongoose from 'mongoose';

const adminActivityLogSchema = new mongoose.Schema(
  {
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    action: {
      type: String,
      required: true,
      index: true,
      maxlength: 80,
    },
    targetType: {
      type: String,
      enum: [
        'event',
        'folder',
        'photo',
        'gallery',
        'user',
        'membership',
        'invitation',
        'ai_job',
        'database',
        'settings',
      ],
      required: true,
      index: true,
    },
    targetId: {
      type: String,
      maxlength: 120,
      index: true,
    },
    result: {
      type: String,
      enum: ['success', 'failure', 'partial'],
      default: 'success',
      index: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    ipHash: {
      type: String,
      maxlength: 32,
    },
  },
  { timestamps: true }
);

adminActivityLogSchema.index({ createdAt: -1 });

const AdminActivityLog = mongoose.model('AdminActivityLog', adminActivityLogSchema);
export default AdminActivityLog;
