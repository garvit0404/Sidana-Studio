import express from 'express';
import rateLimit from 'express-rate-limit';
import authController from '../controllers/authController.js';
import invitationController from '../controllers/invitationController.js';
import { requireAuthentication } from '../middleware/authMiddleware.js';

const router = express.Router();

const guestLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  message: { message: 'Too many verification attempts. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { message: 'Too many admin login attempts. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const otpSendLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 10,
  message: { message: 'Too many OTP requests. Please try again after 10 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const otpVerifyLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 25,
  message: { message: 'Too many verification attempts. Please try again after 10 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Primary Guest Authentication (Invitation Link + Keyed PIN)
router.post('/guest-login', guestLoginLimiter, invitationController.verifyPinAndLogin);

// Direct Admin Authentication
router.post('/admin-login', adminLoginLimiter, authController.adminLogin);

// Admin / Legacy Phone Verification (preserved for admin operations)
router.post('/send-otp', otpSendLimiter, authController.sendOTP);
router.post('/verify-otp', otpVerifyLimiter, authController.verifyOTP);

// Session Management
router.post('/logout', authController.logout);
router.get('/me', requireAuthentication, authController.getMe);

export default router;
