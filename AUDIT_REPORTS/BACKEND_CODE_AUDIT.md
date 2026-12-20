# Sidana Studios — Backend Code Audit

**Date:** December 20, 2026  
**Runtime:** Node.js (local `v24.13.0`, Docker target `v20`), Express `5.2.1` (ESM), Mongoose `9.6.1`  
**Syntax Check:** `43/43` files pass `node --check` (0 errors)  
**Test Suite:** `102/102` pass (0 failures) — see honesty/coverage caveats below.

---

## 1. Entry, Config & Infrastructure Files

### `backend/src/index.js`
- **Missing (Medium/High):** No `SIGTERM` or `SIGINT` handlers! PM2 restarts or VPS reboots kill active Sharp/TF.js jobs without calling `photoQueue.close()` or `mongoose.connection.close()`.
- **Missing (Medium):** No `process.on('unhandledRejection')` or `process.on('uncaughtException')` handlers.
- **L21 (Medium):** `app.listen(PORT)` binds all interfaces (`0.0.0.0`/`::`) instead of `127.0.0.1` when deployed behind Nginx on the same VPS.

### `backend/src/app.js`
- **Missing (High):** `app.set('trust proxy', 1)` is **NOT configured!** Behind Nginx, `express-rate-limit` treats all wedding guests as `127.0.0.1` (one guest or normal traffic locks out the entire wedding at 300 req/15m).
- **L49–51 (High DoS/OOM):** `express.raw({ limit: '50mb' })`, `express.json({ limit: '150mb' })`, `express.urlencoded({ limit: '150mb' })` allow any unauthenticated POST to consume 150 MB of RAM and OOM-kill the 4 GB VPS.
- **L47 (Low):** `cookieParser(process.env.COOKIE_SECRET || process.env.JWT_SECRET)` still includes fallback.
- **L113–128 (High Info Disclosure):** `GET /api/health` is **unauthenticated** and exposes `environment`, `queue.activeJobs` (containing internal `photoId` and `eventId`), memory stats, and uptime.
- **L134–152 (Medium):** Error handler lacks explicit handling for malformed JSON (`SyntaxError` -> 400) and `PayloadTooLargeError` (413), returning 500 instead.

### `backend/src/config/envValidator.js`
- **L38 (Critical):** `const isTest = process.env.NODE_ENV === 'test' || process.argv.some(a => a.includes('--test') || a.includes('test'));` — **Any deployment path or CLI argument containing the substring `test`** (e.g., `/var/www/sidana-test/src/index.js`) silently overrides `NODE_ENV` to `'test'`, skips ALL validation, and populates hardcoded public secrets! *(Live-reproduced!)*
- **L97 (Medium):** `parsed.hostname.includes('localhost')` matches `https://not-localhost.attacker.com`; should check exact equality.
- **L26–36 (Low):** `KNOWN_PLACEHOLDERS` omits `.env.example` placeholder strings (`replace_with_...`, `GENERATE_RANDOM_...`).

### `backend/src/config/logger.js`
- **L44–45 (Medium):** Writes to relative paths `'error.log'` and `'combined.log'` (creating duplicate logs in both root and `backend/`) with **no log rotation (`maxsize`/`maxFiles`)**.
- **L22–26 (Medium):** `redactFormat` ONLY processes `info.message` — leaves structured metadata objects and `error.stack` unredacted.
- **L11 (Low):** Phone regex `(\+?\d{2,4})\d{4,6}(\d{4})` can corrupt 10–14 digit numbers (byte sizes, timestamps).
- **Verified Log Exposure:** Existing `backend/combined.log` (234.6 KB) contains **24 unmasked phone numbers** and **107 absolute server paths**; root `combined.log` (651.6 KB) contains **4 unmasked phone numbers** and **40 absolute paths**.

### `backend/src/config/queue.js`
- **L167–169 (Medium):** `recoverJobs()` uses `$inc: { processingCount: -1, queuedCount: 1 }`, which can push `processingCount` **negative** if counters drift.
- **L161, 189 (Medium):** Loads ALL interrupted/queued `Photo` docs into RAM simultaneously on startup without batch limit.
- **L134–140 (Medium):** Retry `setTimeout` is not `.unref()`ed and not cleared in `close()`, causing lingering timers and post-disconnect DB errors (observed during `phase3_ingestion.test.js`!). Between failure and retry timer firing, duplicate enqueue is possible.

### `backend/src/config/db.js`
- **L6 (Low):** No explicit connection pool options (`maxPoolSize`, `serverSelectionTimeoutMS`, `socketTimeoutMS`) or disconnect/error listeners for MongoDB Atlas resilience.

### `backend/src/config/redis.js`
- **Dead Legacy Stub (Low):** Always exports `null`; still imported by `authController.js`.

---

## 2. Middleware & Routes

### `backend/src/middleware/authMiddleware.js`
- **L22 (Low):** `startsWith('Bearer')` lacks trailing space (`'Bearer '`).
- **L41–46 (Medium):** Checks `invitation.revoked` but **does NOT check `invitation.expiresAt`** — expired invitations remain valid until JWT expiry (7 days).
- **L200–209 (Medium):** `verifyCSRF` validates `Origin` if present, but **does NOT check `Referer`** when `Origin` is omitted.
- **L118 (Low):** Invalid ObjectId `CastError` returns HTTP 500 instead of 400.
- **L5–10 (Low):** Dead unused imports: `Photo`, `PhotoFace`, `GuestMatchSession`, `faceService`.

### `backend/src/middleware/uploadMiddleware.js`
- **L11 (High):** Saves **guest selfies** into `uploads/originals/` alongside master wedding photos! If the server crashes before `unlinkSync`, selfies remain permanently in `uploads/originals/`.
- **L44–45 (High):** `fileSize: 100MB` × `files: 50` = **5 GB per request** on legacy `/api/admin/upload-photos`!

### `backend/src/routes/userRoutes.js`
- **L12 (Critical):** `POST /api/user/invitations/verify-pin` has **NO rate limiter** (unlike `/api/auth/guest-login`).

### `backend/src/routes/adminRoutes.js`
- **L11–14 (Medium):** `chunkUpload` hardcodes relative `'uploads/temp/'` (ignores `TEMP_PATH`) and lacks `fileFilter`.

### `backend/src/routes/authRoutes.js`
- **L47–48 (High):** Legacy SMS OTP routes (`/send-otp`, `/verify-otp`) remain publicly mounted despite Invitation + PIN replacing OTP.

### `backend/src/routes/mediaRoutes.js`
- **L15–19 (Critical):** Thumbnail route only requires `requireEventMembership` (no `requireAuthorizedPhotoAccess`), enabling any Event A guest to view every unmatched Event A thumbnail.

---

## 3. Controllers

### `backend/src/controllers/adminController.js`
- **L284, 339 (High — Cross-Admin Tenant Gap):** `uploadPhotos` uses `Event.findById(eventId)` and `processBatch` skips event ownership check entirely (`studioAdmin: req.user._id`).
- **L52, 57, 132 (Medium):** `getEventIngestionStatus` calls `reconcileCounts()` (DB write) on every 3s GET poll! Both `getEventIngestionStatus` and `getFailedPhotos` expose server filesystem `originalPath`.
- **L163–190 (Medium):** `retryFailedPhotos` does not reset `processingAttempts` and `$inc: { failedCount: -retriedCount }` can drive counts negative.
- **L337 (Low):** `parseInt(...)` not guarded against `NaN` or values `< 1`.
- **L11–20 (Low):** No validation on `name`, `date`, `coverImage` (e.g., `javascript:` URL).

### `backend/src/controllers/authController.js`
- **L51 (High):** Hardcoded OTP `'123456'` for three phone numbers whenever `NODE_ENV !== 'production'` (including staging!).
- **L271–278 (Critical):** `adminLogin` accepts arbitrary `phone` from `req.body` and **promotes that existing user document to `role: 'admin'`**!
- **L197, 307 (High):** Still returns raw JWT `token` in JSON response body.
- **L20, 97, 118, 135, 146 (Low):** Dead `redisConnection` branches.

### `backend/src/controllers/invitationController.js`
- **L291, 360 (Critical):** Both `previewInvitation` and `verifyPinAndLogin` accept short human-readable `code` **without requiring the high-entropy `token`!**
- **L596, 618 (Critical):** `redeemInvitation` makes PIN verification **optional** (`if (pin && !invitation.verifyPin(pin))`), skips lockout/failed-attempt tracking, and `upsert: true` can **reactivate a revoked `EventMembership`!**
- **L24, 108, 146, 184, 218, 240, 258 (High):** Admin invitation/membership handlers never verify `event.studioAdmin === req.user._id`.
- **L535 (High):** `verifyPinAndLogin` still returns raw JWT `token` in JSON body.
- **L34, 102 (Medium):** Allows 4-character custom PINs (contradicts minimum 6-digit PIN rule).
- **L299–321 (Medium):** `previewInvitation` returns distinct HTTP codes/messages (`404`, `403 revoked`, `403 expired`, `409 limit`, `429 locked`), allowing code enumeration.
- **L422 (Medium):** `atomicRedeemQuery` does not re-check `expiresAt > now` or `lockoutUntil <= now` atomically.
- **L146–170 (Medium):** `regenerateInvitation` does not revoke existing guest memberships.
- **L370–415 (Low):** `invitation.phone` binding is never checked in `verifyPinAndLogin`.
- **L57 (Low):** `parseInt(maxUses, 10) || 1` makes unlimited (`0`/`null`) impossible.

### `backend/src/controllers/mediaController.js`
- **L15–20 (Critical):** `getThumbnail` sets `requireMatch: false` — exposes ALL Event A thumbnails to ANY Event A guest!
- **L22, 52, 82 (Critical):** Uses `path.resolve(photo.*Path)` directly — **completely bypasses `storageService.getFilePath()` symlink/traversal defense!**
- **L27, 57 (Medium):** Hardcodes `Content-Type: image/jpeg` even for `.png` and `.webp` derivatives.

### `backend/src/controllers/downloadController.js`
- **L27, 146 (Critical):** Uses `path.resolve(photo.originalPath)` directly — **bypasses `storageService.getFilePath()`!**
- **L135 (High Perf/DoS):** Uses `zlib: { level: 9 }` on already-compressed JPEGs — massive CPU spike on 2 vCPU VPS with ~0% compression gain.
- **L140–143 (High Reliability):** `throw err;` inside `archive.on('error')` crashes the Node.js process (`uncaughtException`)!
- **L42–126 (High):** Duplicates authorization/matching logic (loads all `PhotoFace` into RAM, has partial-migration bug). No concurrency cap on bulk ZIP downloads. Missing `try/catch` guard on invalid `eventId` ObjectId.

### `backend/src/controllers/uploadController.js`
- **L46–61 (High):** Doesn't validate `size <= 0`, `chunkSize <= 0`, `totalChunks <= 0`, `NaN`, or consistency between `size`, `chunkSize`, and `totalChunks`.
- **L160 (High Mem):** `fs.readFileSync(req.file.path)` loads up to 20 MB chunk into RAM + synchronous `writeSync` on event loop; no lock against parallel chunk writes; `offset + len <= size` doesn't prevent overlapping chunk writes (`len > chunkSize`).
- **L250, 282 (High):** `getUploadStatus` and `completeUpload` omit ownership check; `completeUpload` lacks atomic `status: 'assembling'` lock (race condition creates duplicate `Photo` docs & jobs).
- **L321 (High Mem):** `fs.readFileSync(session.tempFilePath)` loads up to **100 MB** into RAM just to compute SHA-256 (should stream!).
- **L369 (Medium):** `fs.renameSync` fails with `EXDEV` across filesystems.
- **L451 (High):** `cleanupAbandonedUploads()` is **never scheduled or called anywhere**.

### `backend/src/controllers/userController.js`
- **L77–90 (High):** `uploadSelfie` never checks that `eventId` exists or that the user has active `EventMembership` before creating `GuestMatchSession`.
- **L22–34 (High):** Does NOT run `imageValidator.validateImagePayload()` (magic-byte / decompression bomb check) on selfies before Sharp/face-api!
- **L89 (Low):** Uses deprecated Mongoose option `{ new: true }`.
- **L118–167 (Medium):** Missing `try/catch` on `Event.findById(eventId)` (`CastError` -> 500).
- **L195–218 (High):** Loads **ALL `PhotoFace` docs** into RAM per guest request; **partial-migration bug** (`if (photoFaces.length > 0) ... else ...`) silently hides legacy photos when mixed!
- **L251 (Medium):** `expiresAt: user.faceEmbeddingExpiry || new Date(+30d)` risks extending expiry if unset.

---

## 4. Models, Services & Utils

- **`EventInvitation.js`:** L34 defaults `pinHash` to hardcoded `'123456'`; L137 `code` only unique per-event, yet lookups ignore `event`.
- **`UploadSession.js`:** L71–75 & L83–88 **duplicate `expiresAt` key** in schema; TTL index deletes DB record without deleting `.part` file on disk.
- **`GuestMatchSession.js`:** `{ user: 1, event: 1 }` index is non-unique (race duplicates possible); stores duplicate copy of selfie embedding.
- **`ConsentRecord.js`:** Stores raw `ipAddress` (unlike hashed IP in `EventInvitation.accessLogs`).
- **`Photo.js`:** Dual storage of `faces` array AND `PhotoFace` collection doubles MongoDB storage; redundant `{ event: 1 }` index.
- **`biometricCleanupService.js`:** `runBiometricCleanup()` has **0 callers anywhere**! Checks `uploads/faces/` while selfies go to `uploads/originals/`.
- **`faceService.js`:**
  - `loadModels()` (L54–56) swallows errors and leaves `isModelLoaded = false`.
  - `detectFaces()` (L156) swallows errors and returns `[]` (indistinguishable from "0 faces").
  - **False positive confirmed live:** Blank solid-peach 100×100 JPEG returned **1 face at 0.749 confidence** (no explicit `SsdMobilenetv1Options` threshold!).
  - EXIF orientation bug: images `<= 1024px` aren't auto-rotated (L102); `scaleX` uses pre-rotation `origWidth` (L114).
  - Global `Module.prototype.require` monkey-patch (L16).
  - `await import('canvas')` on every photo call (L118).
- **`photoAuthorizationService.js`:**
  - Missing `mongoose.Types.ObjectId.isValid(photoId)` check.
  - `session.matchedPhotoIds` cache bypasses future `MATCH_THRESHOLD` increases (L103).
  - `PhotoFace.find({ photo: photo._id })` omits `event: targetEventId` filter (L116).
- **`photoService.js`:**
  - `computeFileSha256` uses `fs.readFileSync` (L13, up to 100 MB RAM).
  - `processBatch()` sets `status: 'processing'` **before** calling `processSinglePhoto()`, causing `queuedCount` **counter drift** (never decremented!).
  - Writes `.png`/`.webp` thumbnails with original extension while `mediaController` hardcodes `image/jpeg`.
  - Stores embeddings in both `PhotoFace` AND `Photo.faces`.
- **`storageService.js`:**
  - `DOWNLOAD_SECRET || JWT_SECRET` fallback still present (L118, 135).
  - `verifyDownloadGrant()` has **0 callers anywhere**!
  - `baseDir = 'uploads'` hardcoded default (ignores `UPLOAD_PATH`).
  - `DisabledS3StorageDriver` correctly throws — S3 is safely disabled.
- **`imageValidator.js`:**
  - `checkMagicBytes` lacks `try/finally` around `fs.closeSync(fd)` (FD leak risk).
  - Does not verify `metadata.format` is in `['jpeg', 'png', 'webp']`.
  - Silently unlinks invalid files (side effect inside validator).
- **`smsService.js`:** Dead legacy service; references uninstalled `twilio`; logs unmasked phone on L47.
- **`resourceMonitor.js`:** Documents shared hosting (`0.9 CPU / 2 GiB / 25 PIDs / 25 GB`) instead of VPS (`2 vCPU / 4 GB / 75 GB`); `cleanupTempFiles` has **0 callers**.
- **`photoWorker.js`:** Dead 12-line wrapper file.
- **`backend/src/models/face-api/ssd_mobilenetv1.json`:** 0-byte leftover file.
- **`backend/scripts/createAdmin.js`:** L11 logs raw `MONGODB_URI` (exposes credentials!).
- **`backend/scripts/benchmark_face_pipeline.js`:** Uses blank solid-color JPEGs and synthetic sine-wave embeddings; still prints `"100% True Positive Rate with 0% False Positive Rate"`.
- **`nginx/nginx.conf`:** Uses Docker hostnames (`http://backend-api:5000`, `http://frontend:3000`) instead of `127.0.0.1`; missing `proxy_request_buffering off;`, CSP, `Permissions-Policy`, and `/_next/static/` caching; deprecated `listen 443 ssl http2;`.
