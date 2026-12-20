import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

/**
 * Storage Service Abstraction
 * Hardened private local filesystem storage with strict canonical path containment
 * and symlink/junction traversal defense.
 */
class LocalStorageDriver {
  constructor(baseDir = process.env.UPLOAD_PATH || 'uploads') {
    this.baseDir = path.resolve(baseDir);
    this.ensureDirectories();
  }

  getBaseDir() {
    // Allow dynamic override in isolated test environments while defaulting to configured baseDir
    return path.resolve(process.env.UPLOAD_PATH || this.baseDir);
  }

  ensureDirectories() {
    const base = this.getBaseDir();
    const dirs = [
      path.join(base, 'originals'),
      path.join(base, 'thumbnails'),
      path.join(base, 'previews'),
      path.join(base, 'faces'),
      path.join(base, 'temp'),
      path.join(base, 'exports'),
    ];
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      }
    }
  }

  /**
   * Canonical Path Containment & Symlink Traversal Defense Check
   * Accepts a relative storage key inside baseDir.
   */
  getFilePath(key) {
    if (!key || typeof key !== 'string') {
      throw new Error('Storage key must be a non-empty string');
    }

    if (/[\0\r\n]/.test(key) || path.isAbsolute(key) || /^[a-zA-Z]:[\\/]/.test(key) || key.startsWith('\\\\')) {
      throw new Error('Invalid storage key: control characters or absolute paths are prohibited');
    }

    const baseDir = this.getBaseDir();
    const canonicalBase = fs.existsSync(baseDir) ? fs.realpathSync(baseDir) : baseDir;
    const resolvedPath = path.resolve(canonicalBase, key);
    const basePrefix = canonicalBase.endsWith(path.sep) ? canonicalBase : canonicalBase + path.sep;

    if (!resolvedPath.startsWith(basePrefix) && resolvedPath !== canonicalBase) {
      throw new Error(`Path traversal escape detected: key "${key}" resolves outside storage base directory`);
    }

    if (fs.existsSync(resolvedPath)) {
      const realPath = fs.realpathSync(resolvedPath);
      if (!realPath.startsWith(basePrefix) && realPath !== canonicalBase) {
        throw new Error(`Symlink traversal escape detected: key "${key}" resolves outside storage base directory`);
      }
      return realPath;
    }

    let currentDir = path.dirname(resolvedPath);
    while (currentDir.length >= canonicalBase.length) {
      if (fs.existsSync(currentDir)) {
        const realDir = fs.realpathSync(currentDir);
        if (!realDir.startsWith(basePrefix) && realDir !== canonicalBase) {
          throw new Error(`Symlink traversal escape detected: parent directory resolves outside storage base directory`);
        }
        break;
      }
      const parentDir = path.dirname(currentDir);
      if (parentDir === currentDir) break;
      currentDir = parentDir;
    }

    return resolvedPath;
  }

  /**
   * Safely resolve a persisted Photo path (which may be a key relative to baseDir,
   * a legacy "uploads/..." relative path, or a legacy absolute path inside baseDir).
   * Rejects ANY path that resolves physically outside baseDir or via symlink escape.
   */
  resolveStoredPath(storedPath) {
    if (!storedPath || typeof storedPath !== 'string') {
      throw new Error('Stored media path must be a non-empty string');
    }
    if (/[\0\r\n]/.test(storedPath)) {
      throw new Error('Invalid stored media path: control characters detected');
    }

    const baseDir = this.getBaseDir();
    const canonicalBase = fs.existsSync(baseDir) ? fs.realpathSync(baseDir) : baseDir;
    const basePrefix = canonicalBase.endsWith(path.sep) ? canonicalBase : canonicalBase + path.sep;

    let candidate;
    if (path.isAbsolute(storedPath) || /^[a-zA-Z]:[\\/]/.test(storedPath)) {
      candidate = path.resolve(storedPath);
    } else {
      // Handle legacy paths prefixed with "uploads/" or "uploads\"
      const normalized = storedPath.replace(/\\/g, '/');
      const stripped = normalized.startsWith('uploads/') ? normalized.slice('uploads/'.length) : normalized;
      candidate = path.resolve(canonicalBase, stripped);
    }

    if (!candidate.startsWith(basePrefix)) {
      throw new Error('Path traversal escape detected: stored media path lies outside storage root');
    }

    if (fs.existsSync(candidate)) {
      const realPath = fs.realpathSync(candidate);
      if (!realPath.startsWith(basePrefix)) {
        throw new Error('Symlink traversal escape detected: stored media path resolves outside storage root');
      }
      return realPath;
    }

    return candidate;
  }

  async uploadFile(filePath, destinationKey) {
    const targetPath = this.getFilePath(destinationKey);
    const targetDir = path.dirname(targetPath);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true, mode: 0o700 });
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

  _getDownloadSecret() {
    const secret = process.env.DOWNLOAD_SECRET;
    if (!secret || secret.trim().length < 32) {
      throw new Error('DOWNLOAD_SECRET is not configured with sufficient entropy.');
    }
    return secret;
  }

  async generateDownloadGrant(photoId, userId, eventId, expiresInSeconds = 300) {
    const payload = `${photoId}:${userId}:${eventId}:${Date.now() + expiresInSeconds * 1000}`;
    const secret = this._getDownloadSecret();
    const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    const token = Buffer.from(`${payload}:${signature}`).toString('base64url');
    return { token, expiresInSeconds };
  }

  verifyDownloadGrant(token) {
    try {
      if (!token || typeof token !== 'string') return null;
      const decoded = Buffer.from(token, 'base64url').toString('utf8');
      const parts = decoded.split(':');
      if (parts.length !== 5) return null;
      const [photoId, userId, eventId, expiryStr, signature] = parts;
      const expiry = parseInt(expiryStr, 10);
      if (!Number.isFinite(expiry) || Date.now() > expiry) return null;

      if (!/^[a-f0-9]{64}$/i.test(signature)) return null;

      const secret = this._getDownloadSecret();
      const expectedPayload = `${photoId}:${userId}:${eventId}:${expiryStr}`;
      const expectedSignature = crypto.createHmac('sha256', secret).update(expectedPayload).digest('hex');

      const sigBuf = Buffer.from(signature, 'hex');
      const expBuf = Buffer.from(expectedSignature, 'hex');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return null;
      }
      return { photoId, userId, eventId, valid: true };
    } catch {
      return null;
    }
  }
}

class DisabledS3StorageDriver {
  constructor() {
    throw new Error(
      'S3 Object Storage is disabled. Sidana Studios V1 is strictly configured for private local filesystem storage.'
    );
  }
}

const driverType = process.env.STORAGE_DRIVER === 's3' ? 's3' : 'local';
const storageService = driverType === 's3' ? new DisabledS3StorageDriver() : new LocalStorageDriver();

export { LocalStorageDriver };
export default storageService;
