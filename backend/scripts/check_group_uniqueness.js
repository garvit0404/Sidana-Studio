import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import Photo from '../src/models/Photo.js';
import onnx from '../src/services/recognition/onnxProvider.js';
import { cosineSimilarity } from '../src/services/recognition/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  await onnx.loadModels({ intraOpNumThreads: 1 });
  const photos = await Photo.find({ event: '6b28238f76cb9654fc7a5d32' })
    .sort({ createdAt: 1, _id: 1 })
    .lean();

  for (const idx of [3, 5]) {
    const p = photos[idx];
    const label = `P0${idx + 1}`;
    const base = await onnx.detectAndEmbed(p.originalPath, { adaptiveTiling: false });
    const adp = await onnx.detectAndEmbed(p.originalPath, { adaptiveTiling: true });
    console.log(`\n=== ${label} base=${base.faces.length} adp=${adp.faces.length} ===`);
    console.log('BASE FACES:');
    base.faces.forEach((f, i) => console.log(`  B${i}`, f.box, `conf=${f.confidence}`, `yaw=${f.framing.yawRatio}`));
    console.log('ADP FACES:');
    adp.faces.forEach((f, i) => console.log(`  A${i}`, f.box, `conf=${f.confidence}`, `yaw=${f.framing.yawRatio}`));
    let maxPair = -1, pair = '';
    for (let a = 0; a < adp.faces.length; a++) {
      for (let b = a + 1; b < adp.faces.length; b++) {
        const c = cosineSimilarity(adp.faces[a].embedding, adp.faces[b].embedding);
        if (c > maxPair) { maxPair = c; pair = `A${a}-A${b}`; }
      }
    }
    console.log(`MAX inter-face cosSim in ADP: ${pair} = ${maxPair.toFixed(4)}`);
  }

  await mongoose.disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
