import express from 'express';
import rateLimit from 'express-rate-limit';
import ContactInquiry from '../models/ContactInquiry.js';
import logger from '../config/logger.js';

const router = express.Router();

const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  message: { message: 'Too many inquiries submitted. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/', contactLimiter, async (req, res) => {
  const { name, email, phone, eventDate, eventCity, service, message } = req.body || {};

  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ message: 'Please provide your full name.' });
  }
  if (!email || typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
    return res.status(400).json({ message: 'Please provide a valid email address.' });
  }
  if (!phone || typeof phone !== 'string' || phone.trim().length < 7) {
    return res.status(400).json({ message: 'Please provide a valid contact phone number.' });
  }

  let parsedDate;
  if (eventDate) {
    const d = new Date(eventDate);
    if (Number.isNaN(d.getTime())) {
      return res.status(400).json({ message: 'Invalid event date format.' });
    }
    parsedDate = d;
  }

  try {
    const inquiry = await ContactInquiry.create({
      name: name.trim().slice(0, 120),
      email: email.trim().toLowerCase().slice(0, 160),
      phone: phone.trim().slice(0, 30),
      eventDate: parsedDate,
      eventCity: typeof eventCity === 'string' ? eventCity.trim().slice(0, 120) : undefined,
      service: typeof service === 'string' ? service.trim().slice(0, 120) : undefined,
      message: typeof message === 'string' ? message.trim().slice(0, 3000) : undefined,
    });

    logger.info(`Contact inquiry recorded: id=${inquiry._id}`);
    res.status(201).json({
      message: 'Your inquiry has been received and saved. Our studio will review it shortly.',
      inquiryId: inquiry._id,
    });
  } catch (err) {
    logger.error(`Error saving contact inquiry: ${err.message}`);
    res.status(500).json({ message: 'Unable to submit inquiry at this time. Please try again later.' });
  }
});

export default router;
