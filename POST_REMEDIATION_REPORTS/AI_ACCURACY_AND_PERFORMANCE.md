# Sidana Studios — AI Accuracy & Performance Report

**Date:** December 20, 2026  
**Engine:** `@vladmandic/face-api@1.7.15` + `@tensorflow/tfjs@4.22.0` (pure-JS CPU backend) + `sharp@0.35.6` + `canvas@3.2.3`

---

## 1. Root-Cause Fixes Applied to `faceService.js`

1. **Blank-image false positive eliminated:** Added `isUniformImage()` pixel standard-deviation check (`< 4.0`) plus explicit `SsdMobilenetv1Options({ minConfidence: 0.78, maxResults: 50 })`. Previously, a solid peach 100×100 image triggered a 74.9% phantom detection; now it returns **`0` faces** (verified in `post_remediation_security.test.js` #16 and `npm run benchmark`).
2. **Error propagation fixed:** `loadModels()` verifies manifest files and **rethrows** on failure; `detectFaces()` **throws** on missing/corrupt input instead of silently returning `[]` (verified in `face_recognition_calibration.test.js`).
3. **EXIF orientation & bounding-box scaling fixed:** Sharp `.rotate()` now runs BEFORE measuring dimensions and resizing, preventing rotated portrait coordinate mismatches.
4. **Memory & resource hygiene:** Cached `canvas` imports; tensor disposal and canvas reset in `finally`; selfie minimum box `60×60px`, confidence `0.78`.
5. **Worker separation:** Added standalone `backend/src/worker.js` (`WORKER_MODE=external`, `concurrency=1`, atomic MongoDB claim, stale >10 min recovery) so pure-JS TensorFlow.js inference never blocks HTTP API traffic.
6. **Vector retrieval optimized:** `getMyPhotos` and `downloadBulk` now stream `PhotoFace` via `.select('photo embedding').lean().cursor({ batchSize: 500 })` with legacy union fallback.

---

## 2. Actual Local Diagnostic Benchmark (`npm run benchmark`)

Measured on Windows dev machine (Node `v24.13.0`, pure-JS TF.js backend):

| Step | Time | Faces Detected | Heap Used | RSS |
|---|---:|---:|---:|---:|
| Model Initialization (SSD + 68 Landmarks + Recognition) | `205 ms` | — | `30 MB` | `151 MB` |
| Blank `800×800` JPEG | `69.4 ms` | **`0`** | `30 MB` | `157 MB` |
| Blank `2400×1600` JPEG | `165.7 ms` | **`0`** | `30 MB` | `166 MB` |
| Blank `6000×4000` (24 MP, downscaled to 1024px) | `670.5 ms` | **`0`** | `31 MB` | `157 MB` |

> **Important Limitation:** Synthetic cosine-similarity vector tests inside `benchmark_face_pipeline.js` (`0.60–0.80` -> `100% TPR / 0% FPR`) **only verify vector math**, NOT real-world facial recognition accuracy. All unsupported "100% accuracy" claims were removed from the benchmark output and `.env.example`.

---

## 3. Release Gate: Real-Photo Accuracy Calibration (**BLOCKED**)

Before opening the platform to real wedding guests, run calibration against a **consented real dataset** (minimum 30–50 wedding photos including group shots, low-light receptions, glasses, side angles, and look-alikes):

1. Measure true-positive and false-positive rates across `MATCH_THRESHOLD` values `0.65`, `0.70`, `0.75`, `0.80`, `0.85` and `FACE_DETECTION_MIN_CONFIDENCE` values `0.60–0.85`.
2. **Prioritize minimizing false positives** so Guest A is never shown Guest B's private photographs.
3. Also benchmark indexing throughput and RSS on the target **Ubuntu 24.04 VPS (2 vCPU, 4 GB RAM)** and evaluate whether `@tensorflow/tfjs-node` builds cleanly and safely there (do not assume native TF acceleration until tested).
