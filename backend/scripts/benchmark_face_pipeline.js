import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import faceService from '../src/services/faceService.js';
import { getMemoryUsage, HOSTING_LIMITS } from '../src/utils/resourceMonitor.js';

function seededRandom(seed) {
  const x = Math.sin(seed++) * 10000;
  return x - Math.floor(x);
}

function generateSyntheticEmbedding(seed = 1, noise = 0) {
  const vec = [];
  let sumSq = 0;
  for (let i = 0; i < 128; i++) {
    const val = Math.sin(seed * 777 + i * 1337) + (noise ? (seededRandom(seed * 1000 + i) - 0.5) * noise : 0);
    vec.push(val);
    sumSq += val * val;
  }
  const norm = Math.sqrt(sumSq);
  return vec.map((v) => v / norm);
}

async function runBenchmark() {
  console.log('\n===============================================================');
  console.log('   SIDANA STUDIOS — FACE PIPELINE LOCAL DIAGNOSTIC BENCHMARK   ');
  console.log('   (Synthetic test only — NOT a real-photo accuracy proof)     ');
  console.log('===============================================================\n');

  console.log('--- 1. TARGET VPS CONSTRAINTS ---');
  console.log(`- CPU Target:         ${HOSTING_LIMITS.cpuCoreEquivalent} vCPU`);
  console.log(`- Memory Target:      ${HOSTING_LIMITS.maxMemoryMb} MiB (4 GiB)`);
  console.log(`- Storage Target:     ${HOSTING_LIMITS.maxStorageGb} GB NVMe SSD`);
  console.log(`- Worker Concurrency: ${HOSTING_LIMITS.defaultQueueConcurrency}\n`);

  console.log('--- 2. MODEL INITIALIZATION & WARMUP ---');
  const memBeforeInit = getMemoryUsage();
  const initStart = Date.now();
  await faceService.loadModels();
  const initDuration = Date.now() - initStart;
  const memAfterInit = getMemoryUsage();

  console.log(`Models loaded in ${initDuration} ms`);
  console.log(`Heap Used: ${memAfterInit.heapUsedMb} MB (Delta: ${(memAfterInit.heapUsedMb - memBeforeInit.heapUsedMb).toFixed(1)} MB)`);
  console.log(`RSS:       ${memAfterInit.rssMb} MB (Delta: ${(memAfterInit.rssMb - memBeforeInit.rssMb).toFixed(1)} MB)\n`);

  console.log('--- 3. BLANK-IMAGE FALSE-POSITIVE & MEMORY CHECK (SHARP DOWNSCALE) ---');
  const testDir = path.resolve('uploads/benchmark_test');
  if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });

  const testImages = [
    { name: 'Blank 800x800', width: 800, height: 800 },
    { name: 'Blank 2400x1600', width: 2400, height: 1600 },
    { name: 'Blank 6000x4000 (downscaled to 1024px)', width: 6000, height: 4000 },
  ];

  for (const imgConfig of testImages) {
    const filePath = path.join(testDir, `bench_${imgConfig.width}x${imgConfig.height}.jpg`);
    await sharp({
      create: {
        width: imgConfig.width,
        height: imgConfig.height,
        channels: 3,
        background: { r: 245, g: 240, b: 232 },
      },
    }).jpeg().toFile(filePath);

    const t0 = process.hrtime.bigint();
    const faces = await faceService.detectFaces(filePath);
    const durationMs = Number(process.hrtime.bigint() - t0) / 1_000_000;
    const memAfter = getMemoryUsage();

    console.log(`[${imgConfig.name}] time=${durationMs.toFixed(1)}ms faces=${faces.length} heap=${memAfter.heapUsedMb}MB rss=${memAfter.rssMb}MB`);
    try { fs.unlinkSync(filePath); } catch {}
  }
  try { fs.rmSync(testDir, { recursive: true, force: true }); } catch {}

  console.log('\n--- 4. SYNTHETIC COSINE-SIMILARITY SANITY CHECK (NOT REAL PHOTOS) ---');
  const thresholds = [0.60, 0.65, 0.70, 0.75, 0.80];
  const results = thresholds.map((thresh) => {
    let tp = 0; let fn = 0; let fp = 0; let tn = 0;
    for (let i = 1; i <= 50; i++) {
      const a = generateSyntheticEmbedding(i, 0);
      const b = generateSyntheticEmbedding(i, 0.15);
      if (faceService.computeSimilarity(a, b) >= thresh) tp++; else fn++;
    }
    for (let i = 1; i <= 50; i++) {
      const a = generateSyntheticEmbedding(i * 10, 0);
      const b = generateSyntheticEmbedding(i * 10 + 5, 0);
      if (faceService.computeSimilarity(a, b) >= thresh) fp++; else tn++;
    }
    return {
      threshold: thresh,
      syntheticTpr: `${((tp / (tp + fn)) * 100).toFixed(1)}%`,
      syntheticFpr: `${((fp / (fp + tn)) * 100).toFixed(1)}%`,
    };
  });
  console.table(results);

  console.log('NOTE: Real-world TPR/FPR and MATCH_THRESHOLD MUST be calibrated using consented');
  console.log('wedding photographs (same-person varied lighting/angles + different-person pairs).');
  console.log('Do NOT treat synthetic vector results above as production accuracy evidence.\n');
}

runBenchmark().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
