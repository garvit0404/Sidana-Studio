import User from '../models/User.js';
import GuestMatchSession from '../models/GuestMatchSession.js';
import ConsentRecord from '../models/ConsentRecord.js';
import logger from '../config/logger.js';
import fs from 'fs';
import path from 'path';

/**
 * Biometric Cleanup Service
 * Enforces strict 30-day guest biometric retention and immediate consent withdrawal cleanup
 * 
 * Note: Studio photo face indexes (PhotoFace) represent studio event gallery metadata 
 * and are governed by studio event retention contracts, NOT guest biometric consent.
 */
export const runBiometricCleanup = async () => {
  const now = new Date();
  logger.info(`Running scheduled biometric retention cleanup at ${now.toISOString()}`);

  try {
    // 1. Physical purge of expired GuestMatchSession documents
    const sessionResult = await GuestMatchSession.deleteMany({
      $or: [
        { expiresAt: { $lte: now } },
        { status: 'expired' },
        { status: 'revoked' },
      ],
    });

    // 2. Clear expired biometric face embeddings on User documents (>30 days)
    const userResult = await User.updateMany(
      {
        faceEmbeddingExpiry: { $lte: now },
        faceEmbedding: { $exists: true },
      },
      {
        $unset: {
          faceEmbedding: 1,
          faceEmbeddingExpiry: 1,
          faceEmbeddingConsentDate: 1,
        },
      }
    );

    // 3. Mark expired ConsentRecord documents
    const consentResult = await ConsentRecord.updateMany(
      {
        expiresAt: { $lte: now },
        revoked: false,
      },
      {
        $set: { revoked: true, revokedAt: now },
      }
    );

    // 4. Clean up any leftover temporary files in faces/ directory
    const facesDir = path.resolve(process.env.FACES_PATH || 'uploads/faces/');
    let purgedFiles = 0;
    if (fs.existsSync(facesDir)) {
      const files = fs.readdirSync(facesDir);
      const oneHourAgo = Date.now() - 60 * 60 * 1000;
      for (const file of files) {
        const filePath = path.join(facesDir, file);
        try {
          const stats = fs.statSync(filePath);
          if (stats.mtimeMs < oneHourAgo) {
            fs.unlinkSync(filePath);
            purgedFiles++;
          }
        } catch {}
      }
    }

    logger.info(
      `Biometric cleanup completed: Purged ${sessionResult.deletedCount} sessions, ` +
      `cleared ${userResult.modifiedCount} expired user embeddings, ` +
      `updated ${consentResult.modifiedCount} consent records, ` +
      `deleted ${purgedFiles} temporary files.`
    );

    return {
      sessionsPurged: sessionResult.deletedCount,
      userEmbeddingsCleared: userResult.modifiedCount,
      consentRecordsUpdated: consentResult.modifiedCount,
      filesPurged: purgedFiles,
    };
  } catch (err) {
    logger.error(`Error executing biometric retention cleanup: ${err.message}`);
    throw err;
  }
};

export default {
  runBiometricCleanup,
};
