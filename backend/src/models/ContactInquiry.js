import mongoose from 'mongoose';

const contactInquirySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
  phone: { type: String, required: true, trim: true, maxlength: 30 },
  eventDate: { type: Date },
  eventCity: { type: String, trim: true, maxlength: 120 },
  service: { type: String, trim: true, maxlength: 120 },
  message: { type: String, trim: true, maxlength: 3000 },
  status: { type: String, enum: ['new', 'reviewed', 'archived'], default: 'new', index: true },
}, { timestamps: true });

const ContactInquiry = mongoose.model('ContactInquiry', contactInquirySchema);
export default ContactInquiry;
