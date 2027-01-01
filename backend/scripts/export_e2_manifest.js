import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import Photo from '../src/models/Photo.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const eventId = '6b28238f76cb9654fc7a5d32';
  const photos = await Photo.find({ event: eventId, isDeleted: { $ne: true } })
    .sort({ createdAt: 1, _id: 1 })
    .lean();

  const items = photos.map((p, i) => ({
    alias: `P${String(i + 1).padStart(2, '0')}`,
    path: fs.existsSync(p.originalPath)
      ? p.originalPath
      : path.resolve(__dirname, '../uploads/originals', path.basename(p.originalPath)),
  }));

  const out = path.resolve(__dirname, '../../ai-engine/benchmarks/private_e2_manifest.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(items, null, 2), 'utf8');
  console.log(`Exported ${items.length} anonymized entries to gitignored manifest.`);
  await mongoose.disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
