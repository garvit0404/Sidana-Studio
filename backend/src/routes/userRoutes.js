import express from 'express';
import userController from '../controllers/userController.js';
import invitationController from '../controllers/invitationController.js';
import downloadController from '../controllers/downloadController.js';
import { requireAuthentication } from '../middleware/authMiddleware.js';
import upload from '../middleware/uploadMiddleware.js';

const router = express.Router();

// Public invitation preview and PIN verification for guests
router.get('/invitations/preview', invitationController.previewInvitation);
router.post('/invitations/verify-pin', invitationController.verifyPinAndLogin);

router.use(requireAuthentication);

// Guest active event memberships
router.get('/events', userController.getGuestEvents);

// Invitation redemption
router.post('/invitations/redeem', invitationController.redeemInvitation);

// Biometric enrollment, status and discovery routes
router.get('/biometrics/status', userController.getBiometricStatus);
router.post('/upload-selfie', upload.single('selfie'), userController.uploadSelfie);
router.get('/my-photos', userController.getMyPhotos);
router.get('/events/:eventId/rematch', userController.getMyPhotos);
router.delete('/biometrics', userController.revokeBiometricConsent);

// Download routes
router.get('/download/:photoId', downloadController.downloadSingle);
router.get('/download/bulk/:eventId', downloadController.downloadBulk);

export default router;
