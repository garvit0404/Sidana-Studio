import mongoose from 'mongoose';

const studioSettingsSchema = new mongoose.Schema(
  {
    studioAdmin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    studioName: {
      type: String,
      default: 'Sidana Studios',
      trim: true,
      maxlength: 120,
    },
    tagline: {
      type: String,
      default: 'Est. 1970',
      trim: true,
      maxlength: 160,
    },
    contactEmail: {
      type: String,
      default: '',
      trim: true,
      maxlength: 160,
    },
    contactPhone: {
      type: String,
      default: '',
      trim: true,
      maxlength: 40,
    },
    address: {
      type: String,
      default: '',
      trim: true,
      maxlength: 300,
    },
    defaultBiometricRetentionDays: {
      type: Number,
      default: 30,
      min: 1,
      max: 90,
    },
    defaultInviteExpiryDays: {
      type: Number,
      default: 60,
      min: 1,
      max: 365,
    },
    workerPaused: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

const StudioSettings = mongoose.model('StudioSettings', studioSettingsSchema);
export default StudioSettings;
