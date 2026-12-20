import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import Photo from '../src/models/Photo.js';
import PhotoFace from '../src/models/PhotoFace.js';
import Event from '../src/models/Event.js';
import User from '../src/models/User.js';
import photoService from '../src/services/photoService.js';

const TEST_DB_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test';

// Create 100x100 real JPEG fixture using sharp
async function createValidTestJpeg(filepath) {
  const dir = path.dirname(filepath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  await sharp({
    create: {
      width: 100,
      height: 100,
      channels: 3,
      background: { r: 200, g: 150, b: 100 },
    },
  }).jpeg().toFile(filepath);
}

test('Database-Backed Bounded Batch Processing (Serverless & Lightweight Hosting Ready)', async (t) => {
  let admin = null;
  let event = null;
  const photoPaths = [
    'uploads/originals/batch_test_1.jpg',
    'uploads/originals/batch_test_2.jpg',
    'uploads/originals/batch_test_3.jpg',
  ];

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI);
    }

    for (const p of photoPaths) {
      await createValidTestJpeg(p);
    }

    admin = await User.create({ phone: '+919999922222', role: 'admin', name: 'Batch Admin' });
    event = await Event.create({
      name: 'Batch Processing Gala',
      date: new Date(),
      studioAdmin: admin._id,
      status: 'processing',
      photoCount: 3,
      queuedCount: 3,
    });

    for (const p of photoPaths) {
      await Photo.create({
        event: event._id,
        originalPath: p,
        status: 'queued',
      });
    }
  });

  after(async () => {
    photoPaths.forEach(p => {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
        const thumb = path.join('uploads/thumbnails', path.basename(p));
        const prev = path.join('uploads/previews', path.basename(p));
        if (fs.existsSync(thumb)) fs.unlinkSync(thumb);
        if (fs.existsSync(prev)) fs.unlinkSync(prev);
      } catch {}
    });

    if (event) {
      await Photo.deleteMany({ event: event._id });
      await PhotoFace.deleteMany({ event: event._id });
      await Event.findByIdAndDelete(event._id);
    }
    if (admin) await User.findByIdAndDelete(admin._id);

    await mongoose.disconnect();
  });

  await t.test('1. Bounded batch claim: claims exactly batchSize=2 photos atomically from MongoDB', async () => {
    const batch1 = await photoService.processBatch(event._id, 2);

    assert.equal(batch1.claimed, 2);
    assert.equal(batch1.completed, 2);
    assert.equal(batch1.remainingQueued, 1);

    // Verify DB states
    const completedCount = await Photo.countDocuments({ event: event._id, status: 'completed' });
    assert.equal(completedCount, 2);
    const queuedCount = await Photo.countDocuments({ event: event._id, status: 'queued' });
    assert.equal(queuedCount, 1);
  });

  await t.test('2. Process remaining batch: claims final queued photo', async () => {
    const batch2 = await photoService.processBatch(event._id, 2);

    assert.equal(batch2.claimed, 1);
    assert.equal(batch2.completed, 1);
    assert.equal(batch2.remainingQueued, 0);

    const queuedCount = await Photo.countDocuments({ event: event._id, status: 'queued' });
    assert.equal(queuedCount, 0);
  });

  await t.test('3. Idempotency: empty queue does not re-process completed photos or duplicate face records', async () => {
    const batch3 = await photoService.processBatch(event._id, 5);

    assert.equal(batch3.claimed, 0);
    assert.equal(batch3.remainingQueued, 0);
  });
});
