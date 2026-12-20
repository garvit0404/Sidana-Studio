# Sidana Studios — Performance & DreamHost VPS Readiness Audit

**Date:** December 20, 2026  
**Target VPS:** DreamHost Self-Managed VPS — Ubuntu 24.04 LTS, **2 vCPU, 4 GB RAM, 75 GB NVMe SSD** (Nginx + PM2 + HTTPS + Private Local Storage + MongoDB Atlas; No Docker, No Redis)

---

## 1. Local Measurements vs. VPS Projections

> **Important Distinction:** All benchmark timings below are from **local Windows (`v24.13.0`) execution** or prior local logs — **NOT** measured on the Ubuntu 24.04 VPS. VPS estimates are clearly labeled as projections.

### Measured Locally
- **Frontend Production Build (`next build --webpack`):** Webpack compile `91s`, TypeScript `11.2s`, Static generation (13 pages) `1.07s`. Peak build memory on Next.js 16 + React Compiler typically requires **1.5–2.5 GB RAM** — **build may OOM on a 4 GB VPS if backend/PM2 is running simultaneously** unless swap space (2–4 GB) is configured or builds happen off-VPS / in CI!
- **Backend Automated Test Suite (includes Sharp + face-api on 3 blank 100×100 JPEGs):**
  - Photo 1 (`batch_test_1.jpg`): **24.2s** (includes model warmup ~1.1s)
  - Photo 2 (`batch_test_2.jpg`): **21.2s**
  - Photo 3 (`batch_test_3.jpg`): **17.9s**
  - *(Note: measured while competing with `next build` on CPU; idle single-photo benchmark previously recorded ~11.2s/photo on pure-JS TensorFlow.js.)*
- **Solid-Color False Positive Check (`task-3719`):**
  - Solid peach `100×100` JPEG: **1 false-positive face (conf 0.749)** detected.
  - Solid beige `800×800` JPEG: 0 faces detected.
- **On-Disk Footprint (Local Repo Today):**
  - `backend/src/models/face-api`: `11.89 MB`
  - `frontend/public/images`: `3.52 MB` (`2.51 MB` is unused `hero-1..4.png`!)
  - `backend/.tmp_test_db`: **`304.08 MB`** (not gitignored!)
  - `mongodb_data`: `305.14 MB`
  - `backend/uploads`: `0.11 MB` (`9` originals, `209` previews, `209` thumbnails leftover from tests)
  - Log files (`combined.log`, `error.log` in root & `backend/`): **`1.51 MB`** unrotated.

---

## 2. Workload Projections: 100 → 4,000 Photographs

Assuming **pure-JS `@tensorflow/tfjs`** at `QUEUE_CONCURRENCY=1` (~11–18s/photo *estimate* on 2 vCPU VPS — **must be benchmarked on actual Ubuntu 24.04 VPS with real DSLR JPEGs**!):

| Event Size | Estimated AI Indexing Time (at ~11s/photo) | Estimated Disk (Originals ~5 MB + Previews ~0.4 MB + Thumbs ~0.04 MB) | Est. `PhotoFace` + Duplicate `Photo.faces` Docs (avg 4 faces/photo) |
|---|---|---|---|
| **100 photos** | ~18–30 min | ~0.55 GB | ~800 face docs (~1.5 MB) |
| **500 photos** | ~1.5–2.5 hrs | ~2.7 GB | ~4,000 face docs (~7.5 MB) |
| **1,000 photos** | ~3.0–5.0 hrs | ~5.5 GB | ~8,000 face docs (~15 MB) |
| **3,000 photos** | **~9.2–15.0 hrs** | **~16.3 GB** | ~24,000 face docs (~45 MB) |
| **4,000 photos** | **~12.2–20.0 hrs** | **~21.8 GB** | ~32,000 face docs (~60 MB) |

> [!WARNING]
> **Disk Capacity Alert (75 GB NVMe SSD):** Ubuntu OS + Node + Nginx + MongoDB backups + logs + frontend/backend ≈ **12–18 GB**. Leaving **~57–63 GB usable**, **only 2–3 full 4,000-photo weddings** (at ~5–6 MB/photo avg, or **even fewer** if DSLR originals are 10–20 MB each = 40–80 GB per wedding!) can fit on local NVMe storage simultaneously! Plan archival/offloading (e.g., Cloudflare R2 / S3 or cold archive deletion after event delivery).

---

## 3. Critical Bottlenecks Identified in Code

1. **Pure-JS `@tensorflow/tfjs` (No Native Acceleration):**
   - `faceService.js` runs pure JS CPU inference (`~11–18s/photo`), blocking the **same Node.js event loop** that serves HTTP API requests, media streams, and guest login! While indexing a 4,000-photo wedding, guest gallery responsiveness will degrade severely.
   - **Recommendation:** Test `@tensorflow/tfjs-node` compatibility on Ubuntu 24.04 (usually 5–10× faster!) OR run processing in a separate PM2 worker process (`QUEUE_CONCURRENCY=1`, `nice -n 10`) isolated from the Express HTTP API process!
2. **Bulk ZIP Download CPU Exhaustion (`downloadController.js:135`):**
   - `archiver('zip', { zlib: { level: 9 } })` compresses already-compressed JPEGs at maximum CPU level — pegs vCPU cores for near-zero savings. Change to `{ store: true }` (or `zlib: { level: 0 }`).
   - Add a concurrency semaphore (max `2` concurrent bulk ZIP downloads).
3. **150 MB JSON Body Limit (`app.js:49–51`):**
   - `express.json({ limit: '150mb' })` allows trivial OOM attacks on a 4 GB VPS. Reduce to `2mb` (`express.raw` `10mb` scoped *only* to the chunk route!).
4. **Synchronous File Buffers (`uploadController.js:160,321`, `photoService.js:13`):**
   - Full 20 MB chunks and 100 MB originals are read synchronously into RAM (`fs.readFileSync`). Switch to Node streams (`fs.createReadStream` + `crypto.createHash`).
5. **Dual Embedding Storage (`Photo.faces` + `PhotoFace`):**
   - Doubles MongoDB Atlas storage & memory usage. Migrate completely to `PhotoFace` and stop writing `Photo.faces`.
6. **Guest Matching Loads All Event `PhotoFace` Docs Into Memory (`userController.js:195`, `downloadController.js:109`):**
   - For a 4,000-photo wedding (~16,000–24,000 face vectors), every `/my-photos` call loads ~25–40 MB of JSON documents per concurrent guest! Use MongoDB cursor streaming (`.cursor({ batchSize: 500 })`) + `.lean()` + `.select('photo embedding')`.
7. **Admin Upload Queue UI Lag (`admin/page.tsx:480`):**
   - Cloning a 4,000-element `uploadQueue` array on every 5 MB chunk creates severe browser main-thread jank; `bytesUploadedWindowRef` grows unboundedly.
8. **Ubuntu 24.04 Native Dependency Compatibility:**
   - `canvas@3.2.3` and `sharp@0.34.5` require system libraries on Ubuntu 24.04 (`build-essential`, `libcairo2-dev`, `libpango1.0-dev`, `libjpeg-dev`, `libgif-dev`, `librsvg2-dev`, `python3`, `pkg-config`).
   - **Node version:** Local dev runs **Node v24.13.0** while Dockerfiles specify **Node 20**. Prebuilt `canvas` binaries must be verified on the exact Node version chosen for Ubuntu 24.04 (recommend **Node 20 LTS** or **Node 22 LTS** — verify `npm ci` compiles `canvas` cleanly!).

---

## 4. Recommended Initial VPS Resource Settings
- **Swap:** Create **4 GB swapfile** on NVMe to protect against build/TF.js spikes.
- **PM2 Limits:**
  - `sidana-backend`: `max_memory_restart: '1200M'`, `instances: 1` (in-process queue is **NOT** safe in PM2 cluster mode!).
  - `sidana-frontend`: `max_memory_restart: '768M'`, `instances: 1`.
  - **Node heap cap:** `--max-old-space-size=1024` for backend.
- **Queue & Upload Bounds:**
  - `QUEUE_CONCURRENCY=1`
  - `UPLOAD_BATCH_SIZE=25`
  - Frontend `MAX_CONCURRENT_UPLOADS=2`
  - `DOWNLOAD_BULK_MAX_CONCURRENT=2`
- **Nginx:** Set `client_max_body_size 15M;` on chunk route (`proxy_request_buffering off;`), `10M;` on selfie route, `2M;` default.
