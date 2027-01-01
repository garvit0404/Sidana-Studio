import express from 'express';
import adminController from '../controllers/adminController.js';
import * as mgmt from '../controllers/adminManagementController.js';
import invitationController from '../controllers/invitationController.js';
import * as uploadController from '../controllers/uploadController.js';
import { requireAuthentication, admin } from '../middleware/authMiddleware.js';
import upload, { chunkUpload } from '../middleware/uploadMiddleware.js';

const router = express.Router();

router.use(requireAuthentication);
router.use(admin);

// Overview & Settings
router.get('/overview', mgmt.getOverview);
router.get('/settings', mgmt.getSettings);
router.patch('/settings', mgmt.updateSettings);
router.get('/activity-logs', mgmt.getActivityLogs);

// Database & Storage Maintenance (controlled, dry-run default)
router.get('/database/stats', mgmt.getDatabaseStats);
router.post('/database/cleanup', mgmt.runDatabaseCleanup);

// AI Processing Console
router.get('/ai/status', mgmt.getAiStatus);
router.patch('/ai/pause', mgmt.setWorkerPaused);

// User & Guest Management (strict RBAC + last-owner protection)
router.get('/users', mgmt.listUsers);
router.get('/users/:userId', mgmt.getUserDetails);
router.patch('/users/:userId/suspend', mgmt.suspendUser);
router.patch('/users/:userId/reactivate', mgmt.reactivateUser);
router.post('/users/:userId/revoke-sessions', mgmt.revokeUserSessions);
router.delete('/users/:userId/biometrics', mgmt.eraseUserBiometrics);
router.patch('/users/:userId/role', mgmt.updateUserRole);
router.delete('/users/:userId', mgmt.deleteUser);

// Event Management
router.post('/create-event', adminController.createEvent);
router.post('/upload-photos', upload.array('photos', 25), adminController.uploadPhotos);
router.get('/events', adminController.getEvents);
router.patch('/events/:eventId', mgmt.updateEvent);
router.patch('/events/:eventId/publish', adminController.publishEvent);
router.patch('/events/:eventId/unpublish', mgmt.unpublishEvent);
router.patch('/events/:eventId/archive', adminController.archiveEvent);
router.patch('/events/:eventId/restore', mgmt.restoreEvent);
router.post('/events/:eventId/delete-preview', mgmt.getEventDeletePreview);
router.delete('/events/:eventId', mgmt.deleteEvent);

// Function Folder Management (Haldi, Mehendi, Wedding, Reception)
router.get('/events/:eventId/folders', mgmt.getFolders);
router.post('/events/:eventId/folders', mgmt.createFolder);
router.patch('/events/:eventId/folders/:folderId', mgmt.updateFolder);
router.delete('/events/:eventId/folders/:folderId', mgmt.deleteFolder);

// Paginated Photo Library Management (event-scoped)
router.get('/events/:eventId/photos', mgmt.getEventPhotos);
router.get('/events/:eventId/photos/failed', adminController.getFailedPhotos);
router.patch('/events/:eventId/photos/:photoId', mgmt.updatePhoto);
router.delete('/events/:eventId/photos/:photoId', mgmt.deletePhoto);
router.post('/events/:eventId/photos/bulk-action', mgmt.bulkPhotoAction);
router.post('/events/:eventId/reindex-all', mgmt.reindexEvent);

// Gallery Management (private_event default; explicit consent for public_portfolio)
router.get('/events/:eventId/galleries', mgmt.getGalleries);
router.post('/events/:eventId/galleries', mgmt.createGallery);
router.patch('/galleries/:galleryId', mgmt.updateGallery);
router.delete('/galleries/:galleryId', mgmt.deleteGallery);

// Resumable Large-Scale Upload Pipeline (route-scoped raw binary parser up to 10MB)
router.post('/events/:eventId/uploads/initiate', uploadController.initiateUpload);
router.patch(
  '/events/:eventId/uploads/:uploadId/chunk',
  express.raw({ type: 'application/octet-stream', limit: '10mb' }),
  chunkUpload.single('chunk'),
  uploadController.uploadChunk
);
router.get('/events/:eventId/uploads/:uploadId/status', uploadController.getUploadStatus);
router.post('/events/:eventId/uploads/:uploadId/complete', uploadController.completeUpload);
router.delete('/events/:eventId/uploads/:uploadId', uploadController.cancelUpload);

// Ingestion Pipeline Diagnostics & Recovery
router.get('/events/:eventId/ingestion-status', adminController.getEventIngestionStatus);
router.post('/events/:eventId/reconcile', adminController.reconcileEventCounts);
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
