import express from 'express';
import mediaController from '../controllers/mediaController.js';
import {
  requireAuthentication,
  requireEventMembership,
  requireAuthorizedPhotoAccess,
} from '../middleware/authMiddleware.js';

const router = express.Router();

// All media delivery routes require authentication
router.use(requireAuthentication);

// Thumbnail delivery: requires active event membership AND photo match authorization (blocks intra-event IDOR)
router.get(
  '/events/:eventId/photos/:photoId/thumbnail',
  requireEventMembership,
  requireAuthorizedPhotoAccess,
  mediaController.getThumbnail
);

// Preview delivery: requires event membership + photo match authorization
router.get(
  '/events/:eventId/photos/:photoId/preview',
  requireEventMembership,
  requireAuthorizedPhotoAccess,
  mediaController.getPreview
);

// Original 4K download: requires event membership + fresh photo match authorization
router.get(
  '/events/:eventId/photos/:photoId/original',
  requireEventMembership,
  requireAuthorizedPhotoAccess,
  mediaController.getOriginal
);

// Download grant generation
router.post(
  '/events/:eventId/photos/:photoId/grant',
  requireEventMembership,
  requireAuthorizedPhotoAccess,
  mediaController.createDownloadGrant
);

export default router;
