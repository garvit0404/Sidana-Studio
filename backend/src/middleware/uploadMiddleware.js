import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const ensureDir = (dir) => {
  const resolved = path.resolve(dir);
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true, mode: 0o700 });
  }
  return resolved;
};

const makeStorage = (dirGetter) =>
  multer.diskStorage({
    destination: (req, file, cb) => {
      try {
        cb(null, ensureDir(dirGetter()));
      } catch (err) {
        cb(err);
      }
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
      const uniqueId = crypto.randomUUID();
      const safeFieldname = (file.fieldname || 'file').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
      cb(null, `${safeFieldname}-${Date.now()}-${uniqueId}${safeExt}`);
    },
  });

export const imageFileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return cb(new Error('Invalid file type. Only JPEG, PNG, and WebP images are allowed.'), false);
  }
  if (!ALLOWED_MIMES.has(file.mimetype)) {
    return cb(new Error('Invalid MIME type. Only JPEG, PNG, and WebP images are allowed.'), false);
  }
  cb(null, true);
};

// Event master photo upload (legacy batch endpoint)
const upload = multer({
  storage: makeStorage(() => process.env.ORIGINALS_PATH || 'uploads/originals'),
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB max per file
    files: 25,
  },
});

// Dedicated isolated temporary upload for guest selfies (NEVER written to originals/)
// Supports single `selfie` field (default) and optional opt-in multi-frame `selfies` burst (max 5).
export const selfieUpload = multer({
  storage: makeStorage(() => process.env.FACES_PATH || 'uploads/faces'),
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max per selfie frame
    files: 5,
  },
});

// Dedicated chunk upload temp storage
export const chunkUpload = multer({
  storage: makeStorage(() => process.env.TEMP_PATH || 'uploads/temp'),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max per chunk
    files: 1,
  },
});

export default upload;
