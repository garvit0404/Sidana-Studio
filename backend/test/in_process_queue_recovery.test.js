import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { InProcessPhotoQueue } from '../src/config/queue.js';
import Photo from '../src/models/Photo.js';
import Event from '../src/models/Event.js';
import User from '../src/models/User.js';

test('In-Process Queue: Restart recovery correctly restores interrupted and pending photos', async () => {
  // Use in-memory or test database
  const mongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test';
  let isConnectedLocally = false;

  try {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 2000 });
      isConnectedLocally = true;
    }
  } catch {
    // If local test mongo is not running, skip DB-dependent assertion gracefully
    return;
  }

  // Clean up any stale queued/processing records from previous test runs
  await Photo.deleteMany({ status: { $in: ['processing', 'queued'] } });
  await User.deleteMany({ phone: '+919999911111' });

  const admin = await User.create({ phone: '+919999911111', role: 'admin', name: 'Recovery Test Admin' });
  const event = await Event.create({
    name: 'Crash Recovery Gala',
    date: new Date(),
    studioAdmin: admin._id,
    status: 'processing',
    photoCount: 2,
    processingCount: 1,
    queuedCount: 1,
  });

  // 1. Photo that was interrupted mid-processing when server died
  const interruptedPhoto = await Photo.create({
    event: event._id,
    originalPath: 'uploads/originals/interrupted.jpg',
    status: 'processing',
    processingAttempts: 1,
  });

  // 2. Photo that was left queued in DB
  const queuedPhoto = await Photo.create({
    event: event._id,
    originalPath: 'uploads/originals/queued.jpg',
    status: 'queued',
    processingAttempts: 0,
  });

  const testQueue = new InProcessPhotoQueue({ concurrency: 1 });
  testQueue.pause(); // Pause worker loop so we can inspect enqueued jobs

  try {
    const recoveryResult = await testQueue.recoverJobs();

    assert.strictEqual(recoveryResult.recoveredInterrupted, 1, 'Should recover 1 interrupted photo');
    assert.strictEqual(recoveryResult.recoveredQueued, 1, 'Should recover 1 queued photo');

    // Verify DB state of interrupted photo was reset to 'queued'
    const refreshedInterrupted = await Photo.findById(interruptedPhoto._id);
    assert.strictEqual(refreshedInterrupted.status, 'queued', 'Interrupted photo status must be restored to queued');

    const stats = testQueue.getStats();
    assert.strictEqual(stats.pendingCount, 2, 'Queue must hold both recovered jobs in memory');
  } finally {
    await testQueue.close(100);
    await Photo.deleteMany({ event: event._id });
    await Event.findByIdAndDelete(event._id);
    await User.findByIdAndDelete(admin._id);
    if (isConnectedLocally) {
      await mongoose.disconnect();
    }
  }
});
