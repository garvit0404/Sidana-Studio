import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import Event from '../models/Event.js';
import EventFolder from '../models/EventFolder.js';
import Gallery from '../models/Gallery.js';
import Photo from '../models/Photo.js';
import PhotoFace from '../models/PhotoFace.js';
import User from '../models/User.js';
import EventMembership from '../models/EventMembership.js';
import EventInvitation from '../models/EventInvitation.js';
import GuestMatchSession from '../models/GuestMatchSession.js';
import ConsentRecord from '../models/ConsentRecord.js';
import UploadSession from '../models/UploadSession.js';
import AdminActivityLog from '../models/AdminActivityLog.js';
import StudioSettings from '../models/StudioSettings.js';
import ContactInquiry from '../models/ContactInquiry.js';
import storageService from '../services/storageService.js';
import { getActiveEngineInfo } from '../services/recognition/index.js';
import faceService from '../services/faceService.js';
import { runBiometricCleanup } from '../services/biometricCleanupService.js';
import { cleanupAbandonedUploads } from './uploadController.js';
import { logAdminActivity } from '../services/auditService.js';
import { getMemoryUsage } from '../utils/resourceMonitor.js';
import logger from '../config/logger.js';

const isValidId = (id) => Boolean(id && mongoose.Types.ObjectId.isValid(id));

const safeRegex = (raw) => {
  const escaped = String(raw || '').trim().slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(escaped, 'i');
};

const getDirSizeStats = (dirPath) => {
  let bytes = 0;
  let files = 0;
  try {
    if (!fs.existsSync(dirPath)) return { bytes: 0, files: 0 };
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const e of entries) {
      const full = path.join(dirPath, e.name);
      if (e.isFile()) {
        try {
          bytes += fs.statSync(full).size;
          files++;
        } catch {}
      }
    }
  } catch {}
  return { bytes, files };
};

const safelyDeleteUnsharedPhotoFiles = async (photo) => {
  const candidates = [
    photo.originalPath,
    photo.thumbnailPath,
    photo.previewPath,
  ].filter(Boolean);

  let deletedFiles = 0;
  for (const rawPath of candidates) {
    const refCount = await Photo.countDocuments({
      _id: { $ne: photo._id },
      $or: [
        { originalPath: rawPath },
        { thumbnailPath: rawPath },
        { previewPath: rawPath },
      ],
    });
    if (refCount > 0) continue; // NEVER delete physical files referenced by another record!
    try {
      const resolved = storageService.resolveStoredPath(rawPath);
      if (fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
        deletedFiles++;
      }
    } catch {
      // Ignore outside-root or missing files cleanly
    }
  }
  return deletedFiles;
};

const permanentlyDeletePhotoDocs = async (photos) => {
  let deletedPhotos = 0;
  let deletedFiles = 0;
  for (const photo of photos) {
    deletedFiles += await safelyDeleteUnsharedPhotoFiles(photo);
    await PhotoFace.deleteMany({ photo: photo._id });
    await Gallery.updateMany({}, { $pull: { photos: { photo: photo._id } } });
    await Event.updateMany({ coverPhoto: photo._id }, { $set: { coverPhoto: null } });
    await EventFolder.updateMany({ coverPhoto: photo._id }, { $set: { coverPhoto: null } });
    await Photo.findByIdAndDelete(photo._id);
    deletedPhotos++;
  }
  return { deletedPhotos, deletedFiles };
};

const countOwners = () => User.countDocuments({ role: 'admin', isOwner: true, status: { $ne: 'deleted' } });

// ── 1. ADMIN OVERVIEW ────────────────────────────────────────────────────────
export const getOverview = async (req, res) => {
  try {
    const adminId = req.user._id;
    const now = new Date();
    const adminEvents = await Event.find({ studioAdmin: adminId }).select('_id status isPublished').lean();
    const eventIds = adminEvents.map((e) => e._id);

    const [
      photoAgg,
      totalUsers,
      activeMemberships,
      activeInvitations,
      expiredInvitations,
      recentLogs,
      totalInquiries,
      settings,
    ] = await Promise.all([
      Photo.aggregate([
        { $match: { event: { $in: eventIds }, isDeleted: { $ne: true } } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            bytes: { $sum: { $ifNull: ['$metadata.size', 0] } },
          },
        },
      ]),
      User.countDocuments({ status: { $ne: 'deleted' } }),
      EventMembership.countDocuments({ event: { $in: eventIds }, status: 'active' }),
      EventInvitation.countDocuments({
        event: { $in: eventIds },
        revoked: false,
        $or: [{ expiresAt: { $gt: now } }, { expiresAt: null }],
      }),
      EventInvitation.countDocuments({
        event: { $in: eventIds },
        $or: [{ revoked: true }, { expiresAt: { $lte: now } }],
      }),
      AdminActivityLog.find({ admin: adminId })
        .sort({ createdAt: -1 })
        .limit(10)
        .select('action targetType targetId result metadata createdAt')
        .lean(),
      ContactInquiry.countDocuments({}),
      StudioSettings.findOne({ studioAdmin: adminId }).lean(),
    ]);

    const photoCounts = { total: 0, queued: 0, processing: 0, completed: 0, failed: 0, totalBytes: 0 };
    for (const row of photoAgg) {
      if (row._id === 'queued' || row._id === 'uploaded') photoCounts.queued += row.count;
      else if (row._id === 'processing') photoCounts.processing += row.count;
      else if (row._id === 'completed') photoCounts.completed += row.count;
      else if (row._id === 'failed') photoCounts.failed += row.count;
      photoCounts.total += row.count;
      photoCounts.totalBytes += row.bytes || 0;
    }

    const baseDir = path.resolve(process.env.UPLOAD_PATH || 'uploads');
    const storageOriginals = getDirSizeStats(path.join(baseDir, 'originals'));
    const storageThumbnails = getDirSizeStats(path.join(baseDir, 'thumbnails'));
    const storagePreviews = getDirSizeStats(path.join(baseDir, 'previews'));
    const storageTemp = getDirSizeStats(path.join(baseDir, 'temp'));

    res.status(200).json({
      events: {
        total: adminEvents.filter((e) => e.status !== 'deleted').length,
        published: adminEvents.filter((e) => e.isPublished && e.status !== 'deleted').length,
        archived: adminEvents.filter((e) => e.status === 'archived').length,
        deleted: adminEvents.filter((e) => e.status === 'deleted').length,
      },
      photos: photoCounts,
      users: {
        total: totalUsers,
        activeMemberships,
      },
      invitations: {
        active: activeInvitations,
        expiredOrRevoked: expiredInvitations,
      },
      inquiries: totalInquiries,
      storage: {
        originals: storageOriginals,
        thumbnails: storageThumbnails,
        previews: storagePreviews,
        temp: storageTemp,
        totalBytes: storageOriginals.bytes + storageThumbnails.bytes + storagePreviews.bytes + storageTemp.bytes,
      },
      health: {
        database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
        ...getActiveEngineInfo(),
        workerMode: process.env.WORKER_MODE || 'embedded',
        workerPaused: Boolean(settings?.workerPaused),
        memory: getMemoryUsage(),
        uptimeSeconds: Math.round(process.uptime()),
      },
      recentActivity: recentLogs,
    });
  } catch (err) {
    logger.error(`Error in getOverview: ${err.message}`);
    res.status(500).json({ message: 'Error loading admin overview.' });
  }
};

// ── 2. EVENT RENAME / EDIT / ARCHIVE / RESTORE / SAFE DELETE ─────────────────
export const updateEvent = async (req, res) => {
  const { eventId } = req.params;
  if (!isValidId(eventId)) return res.status(400).json({ message: 'Invalid Event ID format.' });

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });

    const { name, date, description, coverPhoto } = req.body || {};
    const changes = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 120) {
        return res.status(400).json({ message: 'Event name must be 2–120 characters.' });
      }
      changes.name = { from: event.name, to: name.trim() };
      event.name = name.trim();
    }
    if (date !== undefined) {
      const parsed = new Date(date);
      if (Number.isNaN(parsed.getTime())) return res.status(400).json({ message: 'Invalid event date.' });
      event.date = parsed;
      changes.date = parsed.toISOString().slice(0, 10);
    }
    if (description !== undefined) {
      event.description = typeof description === 'string' ? description.trim().slice(0, 1000) : '';
      changes.descriptionUpdated = true;
    }
    if (coverPhoto !== undefined) {
      if (coverPhoto === null || coverPhoto === '') {
        event.coverPhoto = null;
      } else if (isValidId(coverPhoto)) {
        const photo = await Photo.findOne({ _id: coverPhoto, event: event._id, isDeleted: { $ne: true } }).lean();
        if (!photo) return res.status(404).json({ message: 'Cover photo must belong to this event.' });
        event.coverPhoto = photo._id;
      } else {
        return res.status(400).json({ message: 'Invalid cover photo ID.' });
      }
      changes.coverPhoto = event.coverPhoto ? String(event.coverPhoto) : null;
    }

    await event.save();
    await logAdminActivity({
      adminId: req.user._id,
      action: changes.name ? 'EVENT_RENAME' : 'EVENT_UPDATE',
      targetType: 'event',
      targetId: event._id,
      metadata: changes,
      ip: req.ip,
    });

    res.status(200).json({ message: 'Event updated successfully.', event });
  } catch (err) {
    logger.error(`Error updating event: ${err.message}`);
    res.status(500).json({ message: 'Error updating event.' });
  }
};

export const unpublishEvent = async (req, res) => {
  const { eventId } = req.params;
  if (!isValidId(eventId)) return res.status(400).json({ message: 'Invalid Event ID format.' });
  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });
    event.isPublished = false;
    if (event.status === 'published') event.status = 'ready';
    await event.save();
    await logAdminActivity({ adminId: req.user._id, action: 'EVENT_UNPUBLISH', targetType: 'event', targetId: event._id, ip: req.ip });
    res.status(200).json({ message: 'Event unpublished.', event });
  } catch (err) {
    logger.error(`Error unpublishing event: ${err.message}`);
    res.status(500).json({ message: 'Error unpublishing event.' });
  }
};

export const getEventDeletePreview = async (req, res) => {
  const { eventId } = req.params;
  if (!isValidId(eventId)) return res.status(400).json({ message: 'Invalid Event ID format.' });
  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id }).lean();
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });

    const [folders, photosAgg, memberships, invitations, galleries] = await Promise.all([
      EventFolder.countDocuments({ event: event._id }),
      Photo.aggregate([
        { $match: { event: event._id } },
        { $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: { $ifNull: ['$metadata.size', 0] } } } },
      ]),
      EventMembership.countDocuments({ event: event._id }),
      EventInvitation.countDocuments({ event: event._id }),
      Gallery.countDocuments({ event: event._id }),
    ]);

    res.status(200).json({
      eventId: event._id,
      name: event.name,
      impact: {
        folders,
        photos: photosAgg[0]?.count || 0,
        estimatedBytes: photosAgg[0]?.bytes || 0,
        memberships,
        invitations,
        galleries,
      },
      requiredConfirmText: `DELETE ${event.name}`,
    });
  } catch (err) {
    logger.error(`Error generating event delete preview: ${err.message}`);
    res.status(500).json({ message: 'Error generating delete preview.' });
  }
};

export const deleteEvent = async (req, res) => {
  const { eventId } = req.params;
  const permanent = req.query.permanent === 'true';
  if (!isValidId(eventId)) return res.status(400).json({ message: 'Invalid Event ID format.' });

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });

    if (!permanent) {
      event.status = 'deleted';
      event.isPublished = false;
      event.deletedAt = new Date();
      event.deletedBy = req.user._id;
      await event.save();
      await logAdminActivity({
        adminId: req.user._id,
        action: 'EVENT_SOFT_DELETE',
        targetType: 'event',
        targetId: event._id,
        metadata: { name: event.name },
        ip: req.ip,
      });
      return res.status(200).json({ message: 'Event moved to trash. Guest access is immediately revoked.', event });
    }

    const confirmText = String(req.body?.confirmText || '').trim();
    if (confirmText !== `DELETE ${event.name}`) {
      return res.status(400).json({
        message: `Permanent deletion requires exact confirmation text: "DELETE ${event.name}"`,
      });
    }

    const photos = await Photo.find({ event: event._id });
    const { deletedPhotos, deletedFiles } = await permanentlyDeletePhotoDocs(photos);
    await Promise.all([
      EventFolder.deleteMany({ event: event._id }),
      Gallery.deleteMany({ event: event._id }),
      EventInvitation.deleteMany({ event: event._id }),
      EventMembership.deleteMany({ event: event._id }),
      GuestMatchSession.deleteMany({ event: event._id }),
      UploadSession.deleteMany({ event: event._id }),
      Event.findByIdAndDelete(event._id),
    ]);

    await logAdminActivity({
      adminId: req.user._id,
      action: 'EVENT_PERMANENT_DELETE',
      targetType: 'event',
      targetId: event._id,
      metadata: { name: event.name, deletedPhotos, deletedFiles },
      ip: req.ip,
    });

    res.status(200).json({ message: 'Event permanently deleted.', deletedPhotos, deletedFiles });
  } catch (err) {
    logger.error(`Error deleting event: ${err.message}`);
    res.status(500).json({ message: 'Error deleting event.' });
  }
};

export const restoreEvent = async (req, res) => {
  const { eventId } = req.params;
  if (!isValidId(eventId)) return res.status(400).json({ message: 'Invalid Event ID format.' });
  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });
    event.status = 'draft';
    event.deletedAt = null;
    event.deletedBy = null;
    await event.reconcileCounts();
    await logAdminActivity({ adminId: req.user._id, action: 'EVENT_RESTORE', targetType: 'event', targetId: event._id, ip: req.ip });
    res.status(200).json({ message: 'Event restored successfully.', event });
  } catch (err) {
    logger.error(`Error restoring event: ${err.message}`);
    res.status(500).json({ message: 'Error restoring event.' });
  }
};

// ── 3. FUNCTION FOLDER MANAGEMENT (Haldi, Mehendi, Wedding, Reception) ───────
export const getFolders = async (req, res) => {
  const { eventId } = req.params;
  const includeDeleted = req.query.includeDeleted === 'true';
  if (!isValidId(eventId)) return res.status(400).json({ message: 'Invalid Event ID format.' });

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id }).lean();
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });

    const query = { event: event._id };
    if (!includeDeleted) query.status = { $ne: 'deleted' };

    const [folders, photoAgg] = await Promise.all([
      EventFolder.find(query).sort({ sortOrder: 1, name: 1 }).lean(),
      Photo.aggregate([
        { $match: { event: event._id, isDeleted: { $ne: true } } },
        {
          $group: {
            _id: '$folder',
            count: { $sum: 1 },
            bytes: { $sum: { $ifNull: ['$metadata.size', 0] } },
          },
        },
      ]),
    ]);

    const statsMap = new Map();
    for (const row of photoAgg) {
      statsMap.set(row._id ? String(row._id) : 'unfiled', { count: row.count, bytes: row.bytes || 0 });
    }

    const enriched = folders.map((f) => {
      const s = statsMap.get(String(f._id)) || { count: 0, bytes: 0 };
      return { ...f, photoCount: s.count, storageBytes: s.bytes };
    });

    res.status(200).json({
      folders: enriched,
      unfiled: statsMap.get('unfiled') || { count: 0, bytes: 0 },
    });
  } catch (err) {
    logger.error(`Error fetching folders: ${err.message}`);
    res.status(500).json({ message: 'Error fetching folders.' });
  }
};

export const createFolder = async (req, res) => {
  const { eventId } = req.params;
  const { name, description, sortOrder } = req.body || {};
  if (!isValidId(eventId)) return res.status(400).json({ message: 'Invalid Event ID format.' });
  if (!name || typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 80) {
    return res.status(400).json({ message: 'Folder name (1–80 characters) is required.' });
  }

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id }).lean();
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });

    const folder = await EventFolder.create({
      event: event._id,
      studioAdmin: req.user._id,
      name: name.trim(),
      nameKey: name.trim().toLowerCase(),
      description: typeof description === 'string' ? description.trim().slice(0, 500) : '',
      sortOrder: Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 0,
    });

    await logAdminActivity({
      adminId: req.user._id,
      action: 'FOLDER_CREATE',
      targetType: 'folder',
      targetId: folder._id,
      metadata: { eventId: String(event._id), name: folder.name },
      ip: req.ip,
    });

    res.status(201).json({ folder });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'A folder with this name already exists in this event.' });
    }
    logger.error(`Error creating folder: ${err.message}`);
    res.status(500).json({ message: 'Error creating folder.' });
  }
};

export const updateFolder = async (req, res) => {
  const { eventId, folderId } = req.params;
  if (!isValidId(eventId) || !isValidId(folderId)) {
    return res.status(400).json({ message: 'Invalid Event or Folder ID format.' });
  }

  try {
    const folder = await EventFolder.findOne({ _id: folderId, event: eventId, studioAdmin: req.user._id });
    if (!folder) return res.status(404).json({ message: 'Folder not found or unauthorized.' });

    const { name, description, sortOrder, coverPhoto, status } = req.body || {};
    const meta = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 80) {
        return res.status(400).json({ message: 'Folder name must be 1–80 characters.' });
      }
      meta.name = { from: folder.name, to: name.trim() };
      folder.name = name.trim();
      folder.nameKey = name.trim().toLowerCase();
    }
    if (description !== undefined) {
      folder.description = typeof description === 'string' ? description.trim().slice(0, 500) : '';
    }
    if (sortOrder !== undefined && Number.isFinite(Number(sortOrder))) {
      folder.sortOrder = Number(sortOrder);
    }
    if (coverPhoto !== undefined) {
      if (coverPhoto === null || coverPhoto === '') {
        folder.coverPhoto = null;
      } else if (isValidId(coverPhoto)) {
        const photo = await Photo.findOne({ _id: coverPhoto, event: eventId, isDeleted: { $ne: true } }).lean();
        if (!photo) return res.status(404).json({ message: 'Cover photo must belong to this event.' });
        folder.coverPhoto = photo._id;
      }
    }
    if (status === 'active' || status === 'archived') {
      folder.status = status;
      if (status === 'active') {
        folder.deletedAt = null;
        folder.deletedBy = null;
      }
      meta.status = status;
    }

    await folder.save();
    await logAdminActivity({
      adminId: req.user._id,
      action: meta.name ? 'FOLDER_RENAME' : 'FOLDER_UPDATE',
      targetType: 'folder',
      targetId: folder._id,
      metadata: meta,
      ip: req.ip,
    });

    res.status(200).json({ message: 'Folder updated.', folder });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'Another folder in this event already uses that name.' });
    }
    logger.error(`Error updating folder: ${err.message}`);
    res.status(500).json({ message: 'Error updating folder.' });
  }
};

export const deleteFolder = async (req, res) => {
  const { eventId, folderId } = req.params;
  const mode = String(req.query.mode || 'empty_only'); // empty_only | move_to_root | soft_delete_photos | permanent_delete
  if (!isValidId(eventId) || !isValidId(folderId)) {
    return res.status(400).json({ message: 'Invalid Event or Folder ID format.' });
  }

  try {
    const folder = await EventFolder.findOne({ _id: folderId, event: eventId, studioAdmin: req.user._id });
    if (!folder) return res.status(404).json({ message: 'Folder not found or unauthorized.' });

    const photoCount = await Photo.countDocuments({ event: eventId, folder: folder._id, isDeleted: { $ne: true } });

    if (photoCount > 0 && mode === 'empty_only') {
      return res.status(409).json({
        message: `Folder contains ${photoCount} photo(s). Choose move_to_root, soft_delete_photos, or permanent_delete.`,
        photoCount,
      });
    }

    if (mode === 'permanent_delete') {
      if (String(req.body?.confirmText || '').trim() !== `DELETE ${folder.name}`) {
        return res.status(400).json({ message: `Typed confirmation required: "DELETE ${folder.name}"` });
      }
      const photos = await Photo.find({ event: eventId, folder: folder._id });
      const { deletedPhotos, deletedFiles } = await permanentlyDeletePhotoDocs(photos);
      await EventFolder.findByIdAndDelete(folder._id);
      const event = await Event.findById(eventId);
      if (event) await event.reconcileCounts();

      await logAdminActivity({
        adminId: req.user._id,
        action: 'FOLDER_PERMANENT_DELETE',
        targetType: 'folder',
        targetId: folder._id,
        metadata: { name: folder.name, deletedPhotos, deletedFiles },
        ip: req.ip,
      });
      return res.status(200).json({ message: 'Folder and contained photos permanently deleted.', deletedPhotos, deletedFiles });
    }

    if (photoCount > 0 && mode === 'move_to_root') {
      await Photo.updateMany({ event: eventId, folder: folder._id }, { $set: { folder: null } });
    } else if (photoCount > 0 && mode === 'soft_delete_photos') {
      await Photo.updateMany(
        { event: eventId, folder: folder._id, isDeleted: { $ne: true } },
        { $set: { isDeleted: true, deletedAt: new Date(), deletedBy: req.user._id } }
      );
      const event = await Event.findById(eventId);
      if (event) await event.reconcileCounts();
    }

    folder.status = 'deleted';
    folder.deletedAt = new Date();
    folder.deletedBy = req.user._id;
    await folder.save();

    await logAdminActivity({
      adminId: req.user._id,
      action: 'FOLDER_DELETE',
      targetType: 'folder',
      targetId: folder._id,
      metadata: { name: folder.name, mode, affectedPhotos: photoCount },
      ip: req.ip,
    });

    res.status(200).json({ message: 'Folder deleted safely.', mode, affectedPhotos: photoCount });
  } catch (err) {
    logger.error(`Error deleting folder: ${err.message}`);
    res.status(500).json({ message: 'Error deleting folder.' });
  }
};

// ── 4. PAGINATED PHOTO LIBRARY MANAGEMENT ────────────────────────────────────
export const getEventPhotos = async (req, res) => {
  const { eventId } = req.params;
  if (!isValidId(eventId)) return res.status(400).json({ message: 'Invalid Event ID format.' });

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id }).lean();
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(60, Math.max(1, parseInt(req.query.limit, 10) || 24));
    const includeDeleted = req.query.includeDeleted === 'true';

    const query = { event: event._id };
    if (!includeDeleted) query.isDeleted = { $ne: true };
    if (req.query.status && ['queued', 'processing', 'completed', 'failed'].includes(req.query.status)) {
      query.status = req.query.status;
    }
    if (req.query.folderId === 'unfiled') {
      query.folder = null;
    } else if (req.query.folderId && isValidId(req.query.folderId)) {
      query.folder = req.query.folderId;
    }
    if (req.query.search && String(req.query.search).trim()) {
      const rx = safeRegex(req.query.search);
      query.$or = [{ displayName: rx }, { storageKey: rx }];
    }

    const [total, photos] = await Promise.all([
      Photo.countDocuments(query),
      Photo.find(query)
        .select('_id event folder displayName storageKey originalPath facesCount status processingError processingAttempts processingTimeMs metadata isDeleted deletedAt createdAt')
        .populate('folder', 'name')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    const items = photos.map((p) => ({
      _id: p._id,
      event: p.event,
      folderId: p.folder?._id || null,
      folderName: p.folder?.name || null,
      displayName: p.displayName || path.basename(p.storageKey || p.originalPath || String(p._id)),
      facesCount: p.facesCount || 0,
      status: p.status,
      processingError: p.processingError || null,
      processingAttempts: p.processingAttempts || 0,
      processingTimeMs: p.processingTimeMs || null,
      size: p.metadata?.size || 0,
      width: p.metadata?.width || null,
      height: p.metadata?.height || null,
      isDeleted: Boolean(p.isDeleted),
      deletedAt: p.deletedAt || null,
      createdAt: p.createdAt,
      thumbnailUrl: `/api/media/events/${p.event}/photos/${p._id}/thumbnail`,
      previewUrl: `/api/media/events/${p.event}/photos/${p._id}/preview`,
      originalUrl: `/api/media/events/${p.event}/photos/${p._id}/original`,
    }));

    res.status(200).json({ page, limit, total, totalPages: Math.ceil(total / limit) || 1, photos: items });
  } catch (err) {
    logger.error(`Error fetching photo library: ${err.message}`);
    res.status(500).json({ message: 'Error fetching photo library.' });
  }
};

export const updatePhoto = async (req, res) => {
  const { eventId, photoId } = req.params;
  if (!isValidId(eventId) || !isValidId(photoId)) {
    return res.status(400).json({ message: 'Invalid Event or Photo ID format.' });
  }

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id }).lean();
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });

    const photo = await Photo.findOne({ _id: photoId, event: eventId });
    if (!photo) return res.status(404).json({ message: 'Photo not found in this event.' });

    const { displayName, folderId, restore } = req.body || {};
    if (displayName !== undefined) {
      if (typeof displayName !== 'string' || !displayName.trim() || displayName.trim().length > 180) {
        return res.status(400).json({ message: 'Display filename must be 1–180 characters.' });
      }
      photo.displayName = displayName.trim();
    }
    if (folderId !== undefined) {
      if (folderId === null || folderId === '') {
        photo.folder = null;
      } else if (isValidId(folderId)) {
        // Strictly reject moving to a folder in another event!
        const targetFolder = await EventFolder.findOne({ _id: folderId, event: eventId, status: { $ne: 'deleted' } }).lean();
        if (!targetFolder) {
          return res.status(403).json({ message: 'Target folder does not exist in this event.' });
        }
        photo.folder = targetFolder._id;
      } else {
        return res.status(400).json({ message: 'Invalid folder ID.' });
      }
    }
    if (restore === true && photo.isDeleted) {
      photo.isDeleted = false;
      photo.deletedAt = null;
      photo.deletedBy = null;
    }

    await photo.save();
    if (restore === true) {
      const evDoc = await Event.findById(eventId);
      if (evDoc) await evDoc.reconcileCounts();
    }

    await logAdminActivity({
      adminId: req.user._id,
      action: restore ? 'PHOTO_RESTORE' : 'PHOTO_UPDATE',
      targetType: 'photo',
      targetId: photo._id,
      metadata: { eventId, folderId: photo.folder ? String(photo.folder) : null },
      ip: req.ip,
    });

    res.status(200).json({ message: 'Photo updated.', photo: { _id: photo._id, displayName: photo.displayName, folder: photo.folder, isDeleted: photo.isDeleted } });
  } catch (err) {
    logger.error(`Error updating photo: ${err.message}`);
    res.status(500).json({ message: 'Error updating photo.' });
  }
};

export const deletePhoto = async (req, res) => {
  const { eventId, photoId } = req.params;
  const permanent = req.query.permanent === 'true';
  if (!isValidId(eventId) || !isValidId(photoId)) {
    return res.status(400).json({ message: 'Invalid Event or Photo ID format.' });
  }

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });

    const photo = await Photo.findOne({ _id: photoId, event: eventId });
    if (!photo) return res.status(404).json({ message: 'Photo not found in this event.' });

    if (!permanent) {
      photo.isDeleted = true;
      photo.deletedAt = new Date();
      photo.deletedBy = req.user._id;
      await photo.save();
      await event.reconcileCounts();
      await logAdminActivity({ adminId: req.user._id, action: 'PHOTO_SOFT_DELETE', targetType: 'photo', targetId: photo._id, ip: req.ip });
      return res.status(200).json({ message: 'Photo moved to trash.' });
    }

    const { deletedPhotos, deletedFiles } = await permanentlyDeletePhotoDocs([photo]);
    await event.reconcileCounts();
    await logAdminActivity({ adminId: req.user._id, action: 'PHOTO_PERMANENT_DELETE', targetType: 'photo', targetId: photo._id, metadata: { deletedFiles }, ip: req.ip });
    res.status(200).json({ message: 'Photo permanently deleted.', deletedPhotos, deletedFiles });
  } catch (err) {
    logger.error(`Error deleting photo: ${err.message}`);
    res.status(500).json({ message: 'Error deleting photo.' });
  }
};

export const bulkPhotoAction = async (req, res) => {
  const { eventId } = req.params;
  const { action, photoIds, folderId, confirmText } = req.body || {};
  if (!isValidId(eventId)) return res.status(400).json({ message: 'Invalid Event ID format.' });
  if (!Array.isArray(photoIds) || photoIds.length === 0 || photoIds.length > 200) {
    return res.status(400).json({ message: 'Select between 1 and 200 photos.' });
  }
  const validIds = photoIds.filter((id) => isValidId(id));
  if (validIds.length !== photoIds.length) {
    return res.status(400).json({ message: 'One or more Photo IDs are invalid.' });
  }

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });

    // Strictly ensure EVERY photo belongs to THIS event (prevents cross-event bulk tampering!)
    const scopedCount = await Photo.countDocuments({ _id: { $in: validIds }, event: eventId });
    if (scopedCount !== validIds.length) {
      return res.status(403).json({ message: 'One or more selected photos do not belong to this event.' });
    }

    let affected = 0;
    if (action === 'move_folder') {
      let targetFolder = null;
      if (folderId) {
        if (!isValidId(folderId)) return res.status(400).json({ message: 'Invalid target folder ID.' });
        targetFolder = await EventFolder.findOne({ _id: folderId, event: eventId, status: { $ne: 'deleted' } }).lean();
        if (!targetFolder) return res.status(403).json({ message: 'Target folder does not belong to this event.' });
      }
      const r = await Photo.updateMany({ _id: { $in: validIds }, event: eventId }, { $set: { folder: targetFolder ? targetFolder._id : null } });
      affected = r.modifiedCount;
    } else if (action === 'soft_delete') {
      const r = await Photo.updateMany(
        { _id: { $in: validIds }, event: eventId },
        { $set: { isDeleted: true, deletedAt: new Date(), deletedBy: req.user._id } }
      );
      affected = r.modifiedCount;
      await event.reconcileCounts();
    } else if (action === 'restore') {
      const r = await Photo.updateMany(
        { _id: { $in: validIds }, event: eventId },
        { $set: { isDeleted: false, deletedAt: null, deletedBy: null } }
      );
      affected = r.modifiedCount;
      await event.reconcileCounts();
    } else if (action === 'permanent_delete') {
      if (String(confirmText || '').trim() !== 'DELETE') {
        return res.status(400).json({ message: 'Permanent bulk delete requires typing "DELETE".' });
      }
      const docs = await Photo.find({ _id: { $in: validIds }, event: eventId });
      const resDel = await permanentlyDeletePhotoDocs(docs);
      affected = resDel.deletedPhotos;
      await event.reconcileCounts();
    } else if (action === 'reindex') {
      const r = await Photo.updateMany(
        { _id: { $in: validIds }, event: eventId, isDeleted: { $ne: true } },
        { $set: { status: 'queued', processingError: null, processingAttempts: 0 } }
      );
      affected = r.modifiedCount;
      await event.reconcileCounts();
    } else {
      return res.status(400).json({ message: 'Unsupported bulk action.' });
    }

    await logAdminActivity({
      adminId: req.user._id,
      action: `PHOTO_BULK_${String(action).toUpperCase()}`,
      targetType: 'photo',
      targetId: eventId,
      metadata: { count: affected },
      ip: req.ip,
    });

    res.status(200).json({ message: `Bulk action "${action}" completed.`, affected });
  } catch (err) {
    logger.error(`Error in bulkPhotoAction: ${err.message}`);
    res.status(500).json({ message: 'Error running bulk photo action.' });
  }
};

export const reindexEvent = async (req, res) => {
  const { eventId } = req.params;
  if (!isValidId(eventId)) return res.status(400).json({ message: 'Invalid Event ID format.' });
  if (req.body?.confirm !== true) {
    return res.status(400).json({ message: 'Explicit confirmation required to re-index the entire event.' });
  }
  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });
    const r = await Photo.updateMany(
      { event: eventId, isDeleted: { $ne: true } },
      { $set: { status: 'queued', processingError: null, processingAttempts: 0 } }
    );
    await event.reconcileCounts();
    await logAdminActivity({ adminId: req.user._id, action: 'EVENT_REINDEX_ALL', targetType: 'ai_job', targetId: eventId, metadata: { queued: r.modifiedCount }, ip: req.ip });
    res.status(200).json({ message: `Queued ${r.modifiedCount} photo(s) for re-indexing.`, queued: r.modifiedCount });
  } catch (err) {
    logger.error(`Error re-indexing event: ${err.message}`);
    res.status(500).json({ message: 'Error re-indexing event.' });
  }
};

// ── 5. GALLERY MANAGEMENT (Private Event vs Explicit Public Portfolio) ───────
export const getGalleries = async (req, res) => {
  const { eventId } = req.params;
  if (!isValidId(eventId)) return res.status(400).json({ message: 'Invalid Event ID format.' });
  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id }).lean();
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });
    const galleries = await Gallery.find({ event: eventId, status: { $ne: 'deleted' } }).sort({ createdAt: -1 }).lean();
    res.status(200).json({ galleries });
  } catch (err) {
    logger.error(`Error fetching galleries: ${err.message}`);
    res.status(500).json({ message: 'Error fetching galleries.' });
  }
};

export const createGallery = async (req, res) => {
  const { eventId } = req.params;
  const { title, description, coverPhoto } = req.body || {};
  if (!isValidId(eventId)) return res.status(400).json({ message: 'Invalid Event ID format.' });
  if (!title || typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ message: 'Gallery title is required.' });
  }
  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id }).lean();
    if (!event) return res.status(404).json({ message: 'Event not found or unauthorized.' });

    const gallery = await Gallery.create({
      event: eventId,
      studioAdmin: req.user._id,
      title: title.trim().slice(0, 120),
      description: typeof description === 'string' ? description.trim().slice(0, 1000) : '',
      coverPhoto: isValidId(coverPhoto) ? coverPhoto : null,
      visibility: 'private_event', // STRICT: Never auto-publish to public portfolio
      isPublished: false,
    });
    await logAdminActivity({ adminId: req.user._id, action: 'GALLERY_CREATE', targetType: 'gallery', targetId: gallery._id, ip: req.ip });
    res.status(201).json({ gallery });
  } catch (err) {
    logger.error(`Error creating gallery: ${err.message}`);
    res.status(500).json({ message: 'Error creating gallery.' });
  }
};

export const updateGallery = async (req, res) => {
  const { galleryId } = req.params;
  if (!isValidId(galleryId)) return res.status(400).json({ message: 'Invalid Gallery ID format.' });
  try {
    const gallery = await Gallery.findOne({ _id: galleryId, studioAdmin: req.user._id });
    if (!gallery) return res.status(404).json({ message: 'Gallery not found or unauthorized.' });

    const { title, description, coverPhoto, photos, visibility, publicConsentConfirmed, isPublished } = req.body || {};
    if (title !== undefined) gallery.title = String(title).trim().slice(0, 120);
    if (description !== undefined) gallery.description = String(description).trim().slice(0, 1000);
    if (coverPhoto !== undefined) gallery.coverPhoto = isValidId(coverPhoto) ? coverPhoto : null;

    if (Array.isArray(photos)) {
      const ids = photos.map((p) => p.photo).filter((id) => isValidId(id));
      const count = await Photo.countDocuments({ _id: { $in: ids }, event: gallery.event, isDeleted: { $ne: true } });
      if (count !== ids.length) {
        return res.status(403).json({ message: 'All gallery photos must belong to the linked event.' });
      }
      gallery.photos = photos.map((p, idx) => ({ photo: p.photo, order: Number.isFinite(Number(p.order)) ? Number(p.order) : idx }));
    }

    if (visibility === 'public_portfolio') {
      if (publicConsentConfirmed !== true) {
        return res.status(400).json({
          message: 'Explicit client publication consent confirmation is required before adding private event photos to the public portfolio.',
        });
      }
      gallery.visibility = 'public_portfolio';
      gallery.publicConsentConfirmed = true;
    } else if (visibility === 'private_event') {
      gallery.visibility = 'private_event';
      gallery.publicConsentConfirmed = false;
    }

    if (typeof isPublished === 'boolean') {
      gallery.isPublished = isPublished;
      gallery.publishedAt = isPublished ? new Date() : null;
    }

    await gallery.save();
    await logAdminActivity({
      adminId: req.user._id,
      action: 'GALLERY_UPDATE',
      targetType: 'gallery',
      targetId: gallery._id,
      metadata: { visibility: gallery.visibility, isPublished: gallery.isPublished },
      ip: req.ip,
    });
    res.status(200).json({ gallery });
  } catch (err) {
    logger.error(`Error updating gallery: ${err.message}`);
    res.status(500).json({ message: 'Error updating gallery.' });
  }
};

export const deleteGallery = async (req, res) => {
  const { galleryId } = req.params;
  if (!isValidId(galleryId)) return res.status(400).json({ message: 'Invalid Gallery ID format.' });
  try {
    const gallery = await Gallery.findOne({ _id: galleryId, studioAdmin: req.user._id });
    if (!gallery) return res.status(404).json({ message: 'Gallery not found or unauthorized.' });
    gallery.status = 'deleted';
    gallery.isPublished = false;
    gallery.deletedAt = new Date();
    gallery.deletedBy = req.user._id;
    await gallery.save();
    await logAdminActivity({ adminId: req.user._id, action: 'GALLERY_DELETE', targetType: 'gallery', targetId: gallery._id, ip: req.ip });
    res.status(200).json({ message: 'Gallery deleted.' });
  } catch (err) {
    logger.error(`Error deleting gallery: ${err.message}`);
    res.status(500).json({ message: 'Error deleting gallery.' });
  }
};

// ── 6. USER & GUEST MANAGEMENT (Strict RBAC + Last-Owner Protection) ─────────
export const listUsers = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const query = {};
    if (req.query.status && ['active', 'suspended', 'deleted'].includes(req.query.status)) {
      query.status = req.query.status;
    } else {
      query.status = { $ne: 'deleted' };
    }
    if (req.query.role && ['admin', 'user'].includes(req.query.role)) query.role = req.query.role;
    if (req.query.search && String(req.query.search).trim()) {
      const rx = safeRegex(req.query.search);
      query.$or = [{ name: rx }];
    }

    const [total, users] = await Promise.all([
      User.countDocuments(query),
      User.find(query)
        .select('_id name role isOwner isGuest status faceEmbeddingConsentDate faceEmbeddingExpiry lastLogin lastActivityAt createdAt')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    const userIds = users.map((u) => u._id);
    const memCounts = await EventMembership.aggregate([
      { $match: { user: { $in: userIds }, status: 'active' } },
      { $group: { _id: '$user', count: { $sum: 1 } } },
    ]);
    const memMap = new Map(memCounts.map((r) => [String(r._id), r.count]));

    const items = users.map((u) => ({
      _id: u._id,
      name: u.name || 'Unnamed User',
      role: u.role,
      isOwner: Boolean(u.isOwner),
      isGuest: Boolean(u.isGuest),
      status: u.status || 'active',
      activeMemberships: memMap.get(String(u._id)) || 0,
      hasActiveConsent: Boolean(u.faceEmbeddingExpiry && new Date(u.faceEmbeddingExpiry).getTime() > Date.now()),
      consentExpiry: u.faceEmbeddingExpiry || null,
      lastLogin: u.lastLogin || null,
      createdAt: u.createdAt,
    }));

    res.status(200).json({ page, limit, total, totalPages: Math.ceil(total / limit) || 1, users: items });
  } catch (err) {
    logger.error(`Error listing users: ${err.message}`);
    res.status(500).json({ message: 'Error listing users.' });
  }
};

export const getUserDetails = async (req, res) => {
  const { userId } = req.params;
  if (!isValidId(userId)) return res.status(400).json({ message: 'Invalid User ID.' });
  try {
    const user = await User.findById(userId)
      .select('_id name role isOwner isGuest status suspendedAt suspendedReason faceEmbeddingConsentDate faceEmbeddingExpiry lastLogin lastActivityAt createdAt')
      .lean();
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const [memberships, consents] = await Promise.all([
      EventMembership.find({ user: userId }).populate('event', 'name date status').lean(),
      ConsentRecord.find({ user: userId }).select('event consentGiven consentType policyVersion consentDate expiresAt revoked revokedAt').sort({ consentDate: -1 }).limit(10).lean(),
    ]);
    res.status(200).json({ user, memberships, consents });
  } catch (err) {
    logger.error(`Error reading user details: ${err.message}`);
    res.status(500).json({ message: 'Error fetching user details.' });
  }
};

export const suspendUser = async (req, res) => {
  const { userId } = req.params;
  if (!isValidId(userId)) return res.status(400).json({ message: 'Invalid User ID.' });
  if (userId === req.user._id.toString()) {
    return res.status(400).json({ message: 'You cannot suspend your own active admin account.' });
  }
  try {
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.isOwner && (await countOwners()) <= 1) {
      return res.status(403).json({ message: 'Cannot suspend the last authorized owner account.' });
    }
    user.status = 'suspended';
    user.suspendedAt = new Date();
    user.suspendedReason = String(req.body?.reason || 'Suspended by administrator').slice(0, 300);
    user.sessionVersion = (user.sessionVersion || 0) + 1; // Immediately invalidate all active JWTs!
    await user.save();
    await logAdminActivity({ adminId: req.user._id, action: 'USER_SUSPEND', targetType: 'user', targetId: user._id, ip: req.ip });
    res.status(200).json({ message: 'User suspended and active sessions revoked.' });
  } catch (err) {
    logger.error(`Error suspending user: ${err.message}`);
    res.status(500).json({ message: 'Error suspending user.' });
  }
};

export const reactivateUser = async (req, res) => {
  const { userId } = req.params;
  if (!isValidId(userId)) return res.status(400).json({ message: 'Invalid User ID.' });
  try {
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    user.status = 'active';
    user.suspendedAt = null;
    user.suspendedReason = '';
    await user.save();
    await logAdminActivity({ adminId: req.user._id, action: 'USER_REACTIVATE', targetType: 'user', targetId: user._id, ip: req.ip });
    res.status(200).json({ message: 'User reactivated.' });
  } catch (err) {
    logger.error(`Error reactivating user: ${err.message}`);
    res.status(500).json({ message: 'Error reactivating user.' });
  }
};

export const revokeUserSessions = async (req, res) => {
  const { userId } = req.params;
  if (!isValidId(userId)) return res.status(400).json({ message: 'Invalid User ID.' });
  try {
    const user = await User.findByIdAndUpdate(userId, { $inc: { sessionVersion: 1 } }, { returnDocument: 'after' });
    if (!user) return res.status(404).json({ message: 'User not found.' });
    await logAdminActivity({ adminId: req.user._id, action: 'USER_REVOKE_SESSIONS', targetType: 'user', targetId: user._id, ip: req.ip });
    res.status(200).json({ message: 'All active sessions for this user have been invalidated.' });
  } catch (err) {
    logger.error(`Error revoking sessions: ${err.message}`);
    res.status(500).json({ message: 'Error revoking user sessions.' });
  }
};

export const eraseUserBiometrics = async (req, res) => {
  const { userId } = req.params;
  if (!isValidId(userId)) return res.status(400).json({ message: 'Invalid User ID.' });
  try {
    await Promise.all([
      User.findByIdAndUpdate(userId, {
        $unset: { faceEmbedding: 1, faceEmbeddingConsentDate: 1, faceEmbeddingExpiry: 1 },
      }),
      GuestMatchSession.deleteMany({ user: userId }),
      ConsentRecord.updateMany({ user: userId, revoked: { $ne: true } }, { $set: { revoked: true, revokedAt: new Date() } }),
    ]);
    await logAdminActivity({ adminId: req.user._id, action: 'USER_ERASE_BIOMETRICS', targetType: 'user', targetId: userId, ip: req.ip });
    res.status(200).json({ message: 'User biometric data erased.' });
  } catch (err) {
    logger.error(`Error erasing biometrics: ${err.message}`);
    res.status(500).json({ message: 'Error erasing biometric data.' });
  }
};

export const updateUserRole = async (req, res) => {
  const { userId } = req.params;
  const { role, isOwner } = req.body || {};
  if (!isValidId(userId)) return res.status(400).json({ message: 'Invalid User ID.' });
  // Only an explicitly flagged owner can change roles or owner status
  if (!req.user.isOwner) {
    return res.status(403).json({ message: 'Only an authorized studio owner may modify user roles.' });
  }
  if (!['admin', 'user'].includes(role)) {
    return res.status(400).json({ message: 'Invalid role. Must be admin or user.' });
  }
  try {
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.isOwner && (role !== 'admin' || isOwner === false) && (await countOwners()) <= 1) {
      return res.status(403).json({ message: 'Cannot demote the last authorized owner account.' });
    }
    user.role = role;
    if (typeof isOwner === 'boolean') user.isOwner = role === 'admin' ? isOwner : false;
    user.sessionVersion = (user.sessionVersion || 0) + 1;
    await user.save();
    await logAdminActivity({
      adminId: req.user._id,
      action: 'USER_ROLE_UPDATE',
      targetType: 'user',
      targetId: user._id,
      metadata: { role: user.role, isOwner: user.isOwner },
      ip: req.ip,
    });
    res.status(200).json({ message: 'User role updated.', user: { _id: user._id, role: user.role, isOwner: user.isOwner } });
  } catch (err) {
    logger.error(`Error updating user role: ${err.message}`);
    res.status(500).json({ message: 'Error updating user role.' });
  }
};

export const deleteUser = async (req, res) => {
  const { userId } = req.params;
  if (!isValidId(userId)) return res.status(400).json({ message: 'Invalid User ID.' });
  if (userId === req.user._id.toString()) {
    return res.status(400).json({ message: 'You cannot delete your own active account.' });
  }
  try {
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.isOwner && (await countOwners()) <= 1) {
      return res.status(403).json({ message: 'Cannot delete the last authorized owner account.' });
    }
    user.status = 'deleted';
    user.deletedAt = new Date();
    user.sessionVersion = (user.sessionVersion || 0) + 1;
    user.faceEmbedding = undefined;
    user.faceEmbeddingConsentDate = undefined;
    user.faceEmbeddingExpiry = undefined;
    await user.save();
    await Promise.all([
      EventMembership.updateMany({ user: user._id }, { $set: { status: 'revoked' } }),
      GuestMatchSession.deleteMany({ user: user._id }),
      ConsentRecord.updateMany({ user: user._id }, { $set: { revoked: true, revokedAt: new Date() } }),
    ]);
    await logAdminActivity({ adminId: req.user._id, action: 'USER_DELETE', targetType: 'user', targetId: user._id, ip: req.ip });
    res.status(200).json({ message: 'User deactivated, sessions revoked, memberships revoked, and biometrics erased.' });
  } catch (err) {
    logger.error(`Error deleting user: ${err.message}`);
    res.status(500).json({ message: 'Error deleting user.' });
  }
};

// ── 7. AI PROCESSING CONSOLE ─────────────────────────────────────────────────
export const getAiStatus = async (req, res) => {
  try {
    const events = await Event.find({ studioAdmin: req.user._id, status: { $ne: 'deleted' } }).select('_id name status').lean();
    const eventIds = events.map((e) => e._id);
    const eventMap = new Map(events.map((e) => [String(e._id), e.name]));

    const [byEventAgg, avgAgg, failedSample, settings] = await Promise.all([
      Photo.aggregate([
        { $match: { event: { $in: eventIds }, isDeleted: { $ne: true } } },
        { $group: { _id: { event: '$event', status: '$status' }, count: { $sum: 1 } } },
      ]),
      Photo.aggregate([
        { $match: { event: { $in: eventIds }, processingTimeMs: { $gt: 0 } } },
        { $group: { _id: null, avgMs: { $avg: '$processingTimeMs' } } },
      ]),
      Photo.find({ event: { $in: eventIds }, status: 'failed', isDeleted: { $ne: true } })
        .select('_id event displayName storageKey processingError processingAttempts updatedAt')
        .sort({ updatedAt: -1 })
        .limit(20)
        .lean(),
      StudioSettings.findOne({ studioAdmin: req.user._id }).lean(),
    ]);

    const perEvent = events.map((e) => ({
      eventId: e._id,
      name: e.name,
      queued: 0,
      processing: 0,
      completed: 0,
      failed: 0,
    }));
    const perMap = new Map(perEvent.map((r) => [String(r.eventId), r]));
    const totals = { queued: 0, processing: 0, completed: 0, failed: 0 };

    for (const row of byEventAgg) {
      const target = perMap.get(String(row._id.event));
      const st = row._id.status === 'uploaded' ? 'queued' : row._id.status;
      if (target && target[st] !== undefined) {
        target[st] += row.count;
        totals[st] += row.count;
      }
    }

    const engineInfo = getActiveEngineInfo();
    res.status(200).json({
      workerMode: process.env.WORKER_MODE || 'embedded',
      workerPaused: Boolean(settings?.workerPaused),
      engine: engineInfo.engine,
      modelVersion: engineInfo.modelVersion,
      modelsLoaded: engineInfo.modelsLoaded,
      modelLoadError: engineInfo.engine === 'face-api' ? faceService.getLoadError() || null : null,
      matchThreshold: engineInfo.threshold,
      minConfidence: Number(process.env.FACE_DETECTION_MIN_CONFIDENCE || 0.78),
      avgProcessingTimeMs: Math.round(avgAgg[0]?.avgMs || 0),
      totals,
      perEvent,
      recentFailures: failedSample.map((f) => ({
        _id: f._id,
        eventId: f.event,
        eventName: eventMap.get(String(f.event)) || 'Event',
        filename: f.displayName || path.basename(f.storageKey || String(f._id)),
        error: f.processingError || 'Processing error',
        attempts: f.processingAttempts || 0,
        updatedAt: f.updatedAt,
      })),
    });
  } catch (err) {
    logger.error(`Error fetching AI status: ${err.message}`);
    res.status(500).json({ message: 'Error loading AI processing status.' });
  }
};

export const setWorkerPaused = async (req, res) => {
  const paused = Boolean(req.body?.paused);
  try {
    const settings = await StudioSettings.findOneAndUpdate(
      { studioAdmin: req.user._id },
      { $set: { workerPaused: paused } },
      { upsert: true, returnDocument: 'after' }
    );
    await logAdminActivity({ adminId: req.user._id, action: paused ? 'AI_WORKER_PAUSE' : 'AI_WORKER_RESUME', targetType: 'ai_job', ip: req.ip });
    res.status(200).json({ workerPaused: settings.workerPaused });
  } catch (err) {
    logger.error(`Error updating worker pause state: ${err.message}`);
    res.status(500).json({ message: 'Error updating worker state.' });
  }
};

// ── 8. DATABASE & STORAGE MAINTENANCE (Controlled + Dry-Run Cleanup) ─────────
export const getDatabaseStats = async (req, res) => {
  try {
    const now = new Date();
    const [
      events,
      folders,
      photos,
      trashPhotos,
      photoFaces,
      users,
      memberships,
      invitations,
      expiredInvitations,
      expiredBiometrics,
      abandonedUploads,
      galleries,
      logs,
      inquiries,
    ] = await Promise.all([
      Event.countDocuments({}),
      EventFolder.countDocuments({}),
      Photo.countDocuments({ isDeleted: { $ne: true } }),
      Photo.countDocuments({ isDeleted: true }),
      PhotoFace.countDocuments({}),
      User.countDocuments({}),
      EventMembership.countDocuments({}),
      EventInvitation.countDocuments({}),
      EventInvitation.countDocuments({ $or: [{ revoked: true }, { expiresAt: { $lte: now } }] }),
      User.countDocuments({ faceEmbeddingExpiry: { $lte: now }, faceEmbedding: { $exists: true } }),
      UploadSession.countDocuments({ expiresAt: { $lte: now } }),
      Gallery.countDocuments({}),
      AdminActivityLog.countDocuments({}),
      ContactInquiry.countDocuments({}),
    ]);

    const baseDir = path.resolve(process.env.UPLOAD_PATH || 'uploads');
    const breakdown = {
      originals: getDirSizeStats(path.join(baseDir, 'originals')),
      thumbnails: getDirSizeStats(path.join(baseDir, 'thumbnails')),
      previews: getDirSizeStats(path.join(baseDir, 'previews')),
      faces: getDirSizeStats(path.join(baseDir, 'faces')),
      temp: getDirSizeStats(path.join(baseDir, 'temp')),
    };

    let disk = null;
    try {
      if (typeof fs.statfsSync === 'function') {
        const s = fs.statfsSync(baseDir);
        const total = Number(s.blocks) * Number(s.bsize);
        const free = Number(s.bavail) * Number(s.bsize);
        disk = { totalBytes: total, freeBytes: free, usedBytes: Math.max(0, total - free) };
      }
    } catch {}

    // Detect orphan files inside originals/ not referenced by any Photo document
    const referencedNames = new Set(
      (await Photo.find({}).select('storageKey originalPath').lean()).map((p) =>
        path.basename(p.storageKey || p.originalPath || '')
      )
    );
    let orphanCount = 0;
    const origDir = path.join(baseDir, 'originals');
    if (fs.existsSync(origDir)) {
      for (const e of fs.readdirSync(origDir, { withFileTypes: true })) {
        if (e.isFile() && !referencedNames.has(e.name)) orphanCount++;
      }
    }

    res.status(200).json({
      databaseStatus: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      collections: {
        events,
        folders,
        photos,
        trashPhotos,
        photoFaces,
        users,
        memberships,
        invitations,
        galleries,
        adminActivityLogs: logs,
        contactInquiries: inquiries,
      },
      storage: breakdown,
      disk,
      cleanupPreview: {
        expiredBiometrics,
        expiredInvitations,
        abandonedUploads,
        trashPhotos,
        orphanOriginalFiles: orphanCount,
      },
      backupGuidance: 'Daily Atlas snapshots / mongodump archives retained 7–14 days. See docs/DISASTER_RECOVERY.md.',
    });
  } catch (err) {
    logger.error(`Error fetching database stats: ${err.message}`);
    res.status(500).json({ message: 'Error reading database and storage statistics.' });
  }
};

export const runDatabaseCleanup = async (req, res) => {
  const dryRun = req.body?.dryRun !== false; // Safe default: dryRun=true!
  const targets = Array.isArray(req.body?.targets) ? req.body.targets : [];

  try {
    const now = new Date();
    const summary = { dryRun, actions: {} };

    if (targets.includes('expired_biometrics')) {
      if (dryRun) {
        summary.actions.expired_biometrics = {
          wouldPurgeUsers: await User.countDocuments({ faceEmbeddingExpiry: { $lte: now }, faceEmbedding: { $exists: true } }),
          wouldPurgeSessions: await GuestMatchSession.countDocuments({ expiresAt: { $lte: now } }),
        };
      } else {
        await runBiometricCleanup();
        summary.actions.expired_biometrics = { executed: true };
      }
    }

    if (targets.includes('abandoned_uploads')) {
      if (dryRun) {
        summary.actions.abandoned_uploads = {
          wouldPurgeSessions: await UploadSession.countDocuments({ expiresAt: { $lte: now } }),
        };
      } else {
        await cleanupAbandonedUploads();
        summary.actions.abandoned_uploads = { executed: true };
      }
    }

    if (targets.includes('trash_photos')) {
      const trashDocs = await Photo.find({ isDeleted: true });
      if (dryRun) {
        summary.actions.trash_photos = { wouldPermanentlyDelete: trashDocs.length };
      } else {
        if (String(req.body?.confirmText || '').trim() !== 'EMPTY TRASH') {
          return res.status(400).json({ message: 'Emptying trash requires typing "EMPTY TRASH".' });
        }
        summary.actions.trash_photos = await permanentlyDeletePhotoDocs(trashDocs);
        const events = await Event.find({ studioAdmin: req.user._id });
        for (const ev of events) await ev.reconcileCounts();
      }
    }

    if (!dryRun) {
      await logAdminActivity({
        adminId: req.user._id,
        action: 'DB_CLEANUP_EXECUTE',
        targetType: 'database',
        metadata: { targets },
        ip: req.ip,
      });
    }

    res.status(200).json(summary);
  } catch (err) {
    logger.error(`Error in runDatabaseCleanup: ${err.message}`);
    res.status(500).json({ message: 'Error running database cleanup.' });
  }
};

// ── 9. ACTIVITY LOGS & SETTINGS ──────────────────────────────────────────────
export const getActivityLogs = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const query = {};
    if (req.query.targetType) query.targetType = String(req.query.targetType);
    if (req.query.result) query.result = String(req.query.result);
    if (req.query.search && String(req.query.search).trim()) {
      query.action = safeRegex(req.query.search);
    }

    const [total, logs] = await Promise.all([
      AdminActivityLog.countDocuments(query),
      AdminActivityLog.find(query)
        .populate('admin', 'name role')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    res.status(200).json({ page, limit, total, totalPages: Math.ceil(total / limit) || 1, logs });
  } catch (err) {
    logger.error(`Error loading activity logs: ${err.message}`);
    res.status(500).json({ message: 'Error loading activity logs.' });
  }
};

export const getSettings = async (req, res) => {
  try {
    let settings = await StudioSettings.findOne({ studioAdmin: req.user._id }).lean();
    if (!settings) {
      settings = await StudioSettings.create({ studioAdmin: req.user._id });
    }
    res.status(200).json({ settings });
  } catch (err) {
    logger.error(`Error loading settings: ${err.message}`);
    res.status(500).json({ message: 'Error loading settings.' });
  }
};

export const updateSettings = async (req, res) => {
  try {
    const allowed = ['studioName', 'tagline', 'contactEmail', 'contactPhone', 'address', 'defaultBiometricRetentionDays', 'defaultInviteExpiryDays'];
    const updates = {};
    for (const key of allowed) {
      if (req.body?.[key] !== undefined) updates[key] = req.body[key];
    }
    const settings = await StudioSettings.findOneAndUpdate(
      { studioAdmin: req.user._id },
      { $set: updates },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );
    await logAdminActivity({ adminId: req.user._id, action: 'SETTINGS_UPDATE', targetType: 'settings', metadata: { keys: Object.keys(updates) }, ip: req.ip });
    res.status(200).json({ message: 'Settings saved.', settings });
  } catch (err) {
    logger.error(`Error updating settings: ${err.message}`);
    res.status(500).json({ message: 'Error saving settings.' });
  }
};
