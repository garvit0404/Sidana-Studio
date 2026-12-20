# Sidana Studios — Backend Verification Report

**Date:** December 20, 2026  
**Runtime:** Node.js `v24.13.0`, Express `5.3.0`, Mongoose `9.13.6`, MongoDB `7.0` (isolated `sidana-test` on `127.0.0.1:27018`)

---

## 1. Automated Verification Commands & Results

| Command | Exit Code | Result |
|---|---|---|
| `node --check` on all `src/**/*.js` & `scripts/**/*.js` | `0` | **42 / 42 files valid syntax, 0 errors** |
| `npm test` (`node --test --test-concurrency=1 test/**/*.test.js`) | `0` | **120 tests, 120 pass, 0 fail, 0 skipped, 0 cancelled** (`22,001 ms`) |
| `npm run benchmark` (`scripts/benchmark_face_pipeline.js`) | `0` | Models loaded in `205 ms`; blank 800–6000px images yield `0` faces; RSS `151–166 MB` |
| `npm audit --omit=dev --json` | `0` | `info:0, low:0, moderate:3, high:0, critical:0` (`archiver`, `minimatch`, `readdir-glob`) |

---

## 2. Backend Architecture Verification

- **No Docker / Redis / BullMQ required:** Starts cleanly with `node src/index.js` + MongoDB.
- **Standalone Worker Separation:** `backend/src/worker.js` (`npm run worker`) operates as an independent single-instance process (`WORKER_MODE=external`), leaving the HTTP API process (`sidana-backend`) responsive during CPU-intensive face indexing.
- **Startup Hardening:** Fails fast on missing/weak/placeholder secrets, invalid `MATCH_THRESHOLD`, or insecure non-loopback HTTP `FRONTEND_URL` in production.
- **Graceful Shutdown:** Handles `SIGTERM`/`SIGINT`/`unhandledRejection`/`uncaughtException`, drains timers, stops schedulers, and closes MongoDB cleanly.
- **Log Redaction & Rotation:** Rotated under `backend/logs/` (`10 MB`, `maxFiles: 5`); verified scrubbing of MongoDB URIs, phone numbers, JWTs, Bearer headers, `token=`/`pin=`/`grant=` values, and biometric vectors.

---

## 3. Notable Findings Discovered & Fixed During Verification

1. **`archiver@8.0.0` ESM breaking change:** Switched `downloadController.js` from default export `archiver(...)` to named export `new ZipArchive({ store: true })`. Verified live ZIP streaming in `e2e_full_v1_launch.test.js` and `post_remediation_security.test.js`.
2. **Guest JWT session revocation gap:** Added `.populate('invitation', 'revoked expiresAt')` on the `EventMembership` lookup inside `requireAuthentication`, ensuring even JWTs without `decoded.invitationId` are terminated immediately upon invitation expiry or revocation.
3. **Logger query regex gap:** Updated `redactSensitive()` from `[?&](?:grant|token|pin)=` to `(?:[?&]|\b)((?:grant|token|pin)=)` so space-separated `token=`/`pin=`/`grant=` values are also scrubbed.
4. **Deprecated default export warning:** `express-rate-limit@8.7.6` emits a non-fatal deprecation warning recommending named `{ rateLimit }` import (tracked as low-priority cleanup).
5. **Pre-existing unrotated logs deleted:** Removed 4 old root/`backend/` `combined.log` & `error.log` files containing pre-remediation entries.

---

## 4. Untested / Production-Only Items

- Live MongoDB Atlas SRV connection string & replica-set failover.
- Live Ubuntu 24.04 native module build (`canvas`, `sharp`) and PM2 multi-process orchestration.
- Real Nginx TLS termination + `X-Forwarded-For` `trust proxy` hop count verification.
- Multi-gigabyte event backup/restore drill.
