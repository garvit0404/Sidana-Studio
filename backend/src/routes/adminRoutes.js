import express from 'express';
import multer from 'multer';
import adminController from '../controllers/adminController.js';
import invitationController from '../controllers/invitationController.js';
import * as uploadController from '../controllers/uploadController.js';
import { requireAuthentication, admin } from '../middleware/authMiddleware.js';
import upload from '../middleware/uploadMiddleware.js';

const router = express.Router();

const chunkUpload = multer({
  dest: 'uploads/temp/',
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB max per individual chunk
});

router.use(requireAuthentication);
router.use(admin);

// Event management
router.post('/create-event', adminController.createEvent);
router.post('/upload-photos', upload.array('photos', 50), adminController.uploadPhotos);
router.get('/events', adminController.getEvents);
router.patch('/events/:eventId/publish', adminController.publishEvent);
router.patch('/events/:eventId/archive', adminController.archiveEvent);

// Resumable Large-Scale Upload Pipeline
router.post('/events/:eventId/uploads/initiate', uploadController.initiateUpload);
router.patch('/events/:eventId/uploads/:uploadId/chunk', chunkUpload.single('chunk'), uploadController.uploadChunk);
router.get('/events/:eventId/uploads/:uploadId/status', uploadController.getUploadStatus);
router.post('/events/:eventId/uploads/:uploadId/complete', uploadController.completeUpload);
router.delete('/events/:eventId/uploads/:uploadId', uploadController.cancelUpload);

// Ingestion Pipeline Diagnostics & Recovery
router.get('/events/:eventId/ingestion-status', adminController.getEventIngestionStatus);
router.post('/events/:eventId/reconcile', adminController.reconcileEventCounts);
router.get('/events/:eventId/photos/failed', adminController.getFailedPhotos);
router.post('/events/:eventId/retry-failed', adminController.retryFailedPhotos);
router.post('/events/:eventId/process-batch', adminController.processBatch);

// Private Invitation & Membership administration
router.post('/events/:eventId/invitations', invitationController.createInvitation);
router.get('/events/:eventId/invitations', invitationController.getEventInvitations);
router.get('/events/:eventId/memberships', invitationController.getEventMemberships);
router.patch('/invitations/:invitationId/revoke', invitationController.revokeInvitation);
router.patch('/invitations/:invitationId/pin', invitationController.changePin);
router.patch('/invitations/:invitationId/regenerate', invitationController.regenerateInvitation);
router.patch('/memberships/:membershipId/revoke', invitationController.revokeMembership);

export default router;
