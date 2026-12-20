import express from 'express';
import rateLimit from 'express-rate-limit';
import authController from '../controllers/authController.js';
import invitationController from '../controllers/invitationController.js';
import { requireAuthentication } from '../middleware/authMiddleware.js';

const router = express.Router();

export const guestLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  message: { message: 'Too many verification attempts. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { message: 'Too many admin login attempts. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Primary Guest Authentication (Invitation Link + Keyed PIN)
router.post('/guest-login', guestLoginLimiter, invitationController.verifyPinAndLogin);

// Direct Admin Authentication (bound to pre-provisioned admin identity)
router.post('/admin-login', adminLoginLimiter, authController.adminLogin);

// Session Management
router.post('/logout', authController.logout);
router.get('/me', requireAuthentication, authController.getMe);

export default router;
