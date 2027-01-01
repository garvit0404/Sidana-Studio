import mongoose from 'mongoose';
import sharp from 'sharp';
import dotenv from 'dotenv';
import { createRequire } from 'module';
import { Canvas, Image, ImageData, createCanvas, loadImage } from 'canvas';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const require = createRequire(import.meta.url);
try {
  require.resolve('@tensorflow/tfjs-node');
} catch {
  const Module = require('module');
  const origRequire = Module.prototype.require;
  Module.prototype.require = function (modulePath) {
    if (modulePath === '@tensorflow/tfjs-node') return require('@tensorflow/tfjs');
    return origRequire.apply(this, arguments);
  };
}
const faceapi = require('@vladmandic/face-api/dist/face-api.node.js');
const tf = faceapi.tf || require('@tensorflow/tfjs');
faceapi.env.monkeyPatch({ Canvas, Image, ImageData });

const cosine = (a, b) => {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return d / (Math.sqrt(na) * Math.sqrt(nb));
};
const euclid = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) { const df = a[i] - b[i]; s += df * df; }
  return Math.sqrt(s);
};
const norm = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0));

async function extractRaw(buf) {
  const img = await loadImage(buf);
  const c = createCanvas(img.width, img.height);
  c.getContext('2d').drawImage(img, 0, 0);
  const t = tf.browser.fromPixels(c);
  try {
    const dets = await faceapi
      .detectAllFaces(t, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.78 }))
      .withFaceLandmarks()
      .withFaceDescriptors();
    return dets.map((d) => Array.from(d.descriptor));
  } finally {
    tf.dispose(t);
    c.width = 0; c.height = 0;
  }
}

await faceapi.nets.ssdMobilenetv1.loadFromDisk(path.resolve(__dirname, '../src/models/face-api'));
await faceapi.nets.faceLandmark68Net.loadFromDisk(path.resolve(__dirname, '../src/models/face-api'));
await faceapi.nets.faceRecognitionNet.loadFromDisk(path.resolve(__dirname, '../src/models/face-api'));

await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection.db;
const eventId = new mongoose.Types.ObjectId('6b28238f76cb9654fc7a5d32');
const photos = await db.collection('photos').find({ event: eventId }).sort({ createdAt: 1 }).toArray();
const uploads = await db.collection('uploadsessions').countDocuments({ event: eventId });
console.log('E2_TOTAL_PHOTOS:', photos.length, 'UPLOAD_SESSIONS:', uploads);

// Test horizontal flip invariance on 3 real single-face portraits: P03 (idx 2), P12 (idx 11), P15 (idx 14)
for (const idx of [2, 11, 14]) {
  const p = photos[idx];
  const origBuf = await sharp(p.originalPath).rotate().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).toBuffer();
  const flipBuf = await sharp(origBuf).flop().toBuffer();
  const rOrig = await extractRaw(origBuf);
  const rFlip = await extractRaw(flipBuf);
  if (rOrig[0] && rFlip[0]) {
    console.log(`FLIP_CHECK P${String(idx + 1).padStart(2, '0')}:`, {
      origNorm: Number(norm(rOrig[0]).toFixed(4)),
      flipNorm: Number(norm(rFlip[0]).toFixed(4)),
      cosSim: Number(cosine(rOrig[0], rFlip[0]).toFixed(4)),
      rawEuclidDist: Number(euclid(rOrig[0], rFlip[0]).toFixed(4)),
      chordDist: Number(Math.sqrt(2 * (1 - cosine(rOrig[0], rFlip[0]))).toFixed(4)),
    });
  } else {
    console.log(`FLIP_CHECK P${String(idx + 1).padStart(2, '0')}: face count mismatch`, rOrig.length, rFlip.length);
  }
}

await mongoose.disconnect();
