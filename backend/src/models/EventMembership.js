import mongoose from 'mongoose';

const eventMembershipSchema = new mongoose.Schema({
  event: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Event',
    required: true,
    index: true,
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  invitation: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'EventInvitation',
  },
  role: {
    type: String,
    enum: ['guest', 'vip', 'family', 'photographer', 'admin'],
    default: 'guest',
  },
  status: {
    type: String,
    enum: ['active', 'revoked', 'expired'],
    default: 'active',
    index: true,
  },
  verifiedAt: {
    type: Date,
    default: Date.now,
  },
}, { timestamps: true });

// Prevent duplicate membership records for the same user in an event
eventMembershipSchema.index({ event: 1, user: 1 }, { unique: true });

const EventMembership = mongoose.model('EventMembership', eventMembershipSchema);
export default EventMembership;
