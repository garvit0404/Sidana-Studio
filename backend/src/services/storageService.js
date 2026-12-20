import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import logger from '../config/logger.js';

/**
 * Storage Service Abstraction
 * Implements hardened private local storage with strict canonical path containment.
 * Incomplete S3 driver is explicitly disabled until fully configured with authenticated cloud credentials.
 */
class LocalStorageDriver {
  constructor(baseDir = 'uploads') {
    this.baseDir = path.resolve(baseDir);
    this.ensureDirectories();
  }

  ensureDirectories() {
    const dirs = [
      path.join(this.baseDir, 'originals'),
      path.join(this.baseDir, 'thumbnails'),
      path.join(this.baseDir, 'previews'),
      path.join(this.baseDir, 'faces'),
      path.join(this.baseDir, 'temp'),
      path.join(this.baseDir, 'exports'),
    ];
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
  }

  /**
   * Canonical Path Containment & Symlink Traversal Defense Check
   * Strictly enforces that all storage keys resolve inside the configured private base directory.
   * Defends against path traversal ('../'), absolute paths, null bytes, and symlinks pointing outside baseDir.
   */
  getFilePath(key) {
    if (!key || typeof key !== 'string') {
      throw new Error('Storage key must be a non-empty string');
    }

    // Reject control characters, null bytes, or absolute paths
    if (/[\0\r\n]/.test(key) || path.isAbsolute(key)) {
      throw new Error('Invalid storage key: control characters or absolute paths are prohibited');
    }

    const canonicalBase = fs.existsSync(this.baseDir)
      ? fs.realpathSync(this.baseDir)
      : path.resolve(this.baseDir);
    const resolvedPath = path.resolve(canonicalBase, key);

    // 1. Lexical prefix containment check
    if (!resolvedPath.startsWith(canonicalBase + path.sep) && resolvedPath !== canonicalBase) {
      throw new Error(`Path traversal escape detected: key "${key}" resolves outside storage base directory`);
    }

    // 2. Symlink Traversal Defense:
    // If the file or link exists on disk, resolve the true physical location via realpathSync
    if (fs.existsSync(resolvedPath)) {
      const realPath = fs.realpathSync(resolvedPath);
      if (!realPath.startsWith(canonicalBase + path.sep) && realPath !== canonicalBase) {
        throw new Error(`Symlink traversal escape detected: key "${key}" resolves to "${realPath}" outside storage base directory`);
      }
      return realPath;
    }

    // 3. For pending writes/uploads, inspect existing ancestor directories for symlink escapes
    let currentDir = path.dirname(resolvedPath);
    while (currentDir.length >= canonicalBase.length) {
      if (fs.existsSync(currentDir)) {
        const realDir = fs.realpathSync(currentDir);
        if (!realDir.startsWith(canonicalBase + path.sep) && realDir !== canonicalBase) {
          throw new Error(`Symlink traversal escape detected: parent directory "${currentDir}" resolves outside storage base directory`);
        }
        break;
      }
      const parentDir = path.dirname(currentDir);
      if (parentDir === currentDir) break;
      currentDir = parentDir;
    }

    return resolvedPath;
  }

  async uploadFile(filePath, destinationKey) {
    const targetPath = this.getFilePath(destinationKey);
    const targetDir = path.dirname(targetPath);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    fs.copyFileSync(filePath, targetPath);
    return { key: destinationKey, location: targetPath };
  }

  async getFileStream(key) {
    const targetPath = this.getFilePath(key);
    if (!fs.existsSync(targetPath)) {
      throw new Error(`File not found in storage: ${key}`);
    }
    return fs.createReadStream(targetPath);
  }

  async deleteFile(key) {
    const targetPath = this.getFilePath(key);
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
      return true;
    }
    return false;
  }

  async generateDownloadGrant(photoId, userId, eventId, expiresInSeconds = 300) {
    // Generate an HMAC-signed short-lived token for authorized download
    const payload = `${photoId}:${userId}:${eventId}:${Date.now() + expiresInSeconds * 1000}`;
    const secret = process.env.DOWNLOAD_SECRET || process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('DOWNLOAD_SECRET is not configured in environment.');
    }
    const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    const token = Buffer.from(`${payload}:${signature}`).toString('base64url');
    return { token, expiresInSeconds };
  }

  verifyDownloadGrant(token) {
    try {
      const decoded = Buffer.from(token, 'base64url').toString('utf8');
      const parts = decoded.split(':');
      if (parts.length !== 5) return null;
      const [photoId, userId, eventId, expiryStr, signature] = parts;
      const expiry = parseInt(expiryStr, 10);
      if (Date.now() > expiry) return null;

      const secret = process.env.DOWNLOAD_SECRET || process.env.JWT_SECRET;
      if (!secret) {
        throw new Error('DOWNLOAD_SECRET is not configured in environment.');
      }
      const expectedPayload = `${photoId}:${userId}:${eventId}:${expiryStr}`;
      const expectedSignature = crypto.createHmac('sha256', secret).update(expectedPayload).digest('hex');

      if (!crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expectedSignature, 'hex'))) {
        return null;
      }
      return { photoId, userId, eventId, valid: true };
    } catch {
      return null;
    }
  }
}

/**
 * Disabled S3 Storage Driver
 * Explicitly rejects S3 operations unless full AWS SDK credentials and verified pre-signing are implemented.
 * Prevents return of fabricated download URLs or unverified upload confirmations.
 */
class DisabledS3StorageDriver {
  constructor() {
    throw new Error(
      'S3 Object Storage is disabled. Sidana Studios V1 is strictly configured for private local filesystem storage.'
    );
  }
}

const driverType = process.env.STORAGE_DRIVER === 's3' ? 's3' : 'local';
const storageService = driverType === 's3' ? new DisabledS3StorageDriver() : new LocalStorageDriver();

export default storageService;
