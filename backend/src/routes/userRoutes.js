import express from 'express';
import rateLimit from 'express-rate-limit';
import userController from '../controllers/userController.js';
import invitationController from '../controllers/invitationController.js';
import downloadController from '../controllers/downloadController.js';
import { requireAuthentication } from '../middleware/authMiddleware.js';
import { selfieUpload } from '../middleware/uploadMiddleware.js';
import { guestLoginLimiter } from './authRoutes.js';

const router = express.Router();

const previewLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: { message: 'Too many invitation lookup requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Public invitation preview and rate-limited PIN verification (identical controls to /api/auth/guest-login)
router.get('/invitations/preview', previewLimiter, invitationController.previewInvitation);
router.post('/invitations/verify-pin', guestLoginLimiter, invitationController.verifyPinAndLogin);

router.use(requireAuthentication);

// Guest active event memberships
router.get('/events', userController.getGuestEvents);

// Invitation redemption (strictly requires token + PIN + lockout)
router.post('/invitations/redeem', guestLoginLimiter, invitationController.redeemInvitation);

// Biometric enrollment, status and discovery routes
router.get('/biometrics/status', userController.getBiometricStatus);
router.post(
  '/upload-selfie',
  selfieUpload.fields([
    { name: 'selfie', maxCount: 1 },
    { name: 'selfies', maxCount: 5 },
  ]),
  userController.uploadSelfie
);
router.get('/my-photos', userController.getMyPhotos);
router.get('/events/:eventId/rematch', userController.getMyPhotos);
router.delete('/biometrics', userController.revokeBiometricConsent);

// Authorized download routes
router.get('/download/:photoId', downloadController.downloadSingle);
router.get('/download/bulk/:eventId', downloadController.downloadBulk);

export default router;
