# Sidana Studios — Post-Remediation Fixes Changelog

**Date:** December 20, 2026  
**Baseline Git Commit:** `chore: pre-remediation baseline checkpoint`  
**Modified / Created / Deleted Entries:** 86 entries in `git status -s` (including new reports and screenshots)  
**Scope:** Local remediation only. **Zero VPS deployments performed.**

---

## 1. Deleted Dead Files & Unused Assets

| Path | Reason |
|---|---|
| `backend/src/config/redis.js` | Dead Redis stub; architecture uses MongoDB-backed queue/worker only |
| `backend/src/services/smsService.js` | Dead SMS OTP stub; guest auth uses private invitation link + PIN |
| `backend/src/workers/photoWorker.js` | Replaced by standalone `backend/src/worker.js` |
| `backend/src/models/face-api/ssd_mobilenetv1.json` | Empty 0-byte leftover file |
| `check_ssr.mjs` | Unused root diagnostic script |
| `frontend/public/images/hero-1.png` .. `hero-4.png` | 2.51 MB unused PNG assets superseded by `.webp` files |
| `frontend/public/{file,globe,next,vercel,window}.svg` | Unused create-next-app boilerplate SVGs |
| `combined.log`, `error.log` (root & `backend/`) | Pre-remediation unrotated logs (contained unmasked phones) |

---

## 2. New Files Created

- `backend/src/worker.js` — Standalone MongoDB-backed AI indexing worker (`concurrency=1`, atomic `findOneAndUpdate` claim, stale >10 min job recovery, graceful `SIGTERM`/`SIGINT`).
- `backend/src/routes/contactRoutes.js` — Rate-limited (`10/hr`), validated `POST /api/contact` endpoint.
- `backend/src/models/ContactInquiry.js` — Mongoose model persisting contact form submissions.
- `backend/test/_testEnv.js` — Isolated test environment bootstrap (no hardcoded runtime secrets).
- `backend/test/post_remediation_security.test.js` — 18-case regression suite testing production code directly.
- `ecosystem.config.cjs` — PM2 process config for Ubuntu 24.04 VPS (`sidana-frontend`, `sidana-backend` `WORKER_MODE=external`, `sidana-worker` `instances: 1`).
- `backend/.env.staging.example` — Sanitized staging environment template.

---

## 3. Dependency Upgrades & Removals

### Backend (`backend/package.json` & `package-lock.json`)
- Upgraded: `mongoose@9.13.6`, `express@5.3.0`, `express-rate-limit@8.7.6`, `multer@2.5.0`, `sharp@0.35.6`, `archiver@8.0.0`.
- Applied safe `npm audit fix` (no `--force`).
- Updated `downloadController.js` from default import `archiver(...)` to named export `new ZipArchive({ store: true })` for `archiver@8.0.0` compatibility.
- Production `npm audit --omit=dev`: **18 -> 3 (0 critical, 0 high, 3 moderate)**.

### Frontend (`frontend/package.json` & `package-lock.json`)
- Uninstalled unused: `shadcn-ui`, `sharp`, `zod`, `react-hook-form`, `@hookform/resolvers`, `clsx`, `tailwind-merge`.
- Upgraded: `next@16.5.3`, `axios@1.22.0`, dev `eslint-config-next@16.5.3`.
- Applied safe `npm audit fix` (no `--force`).
- Production `npm audit --omit=dev`: **10 -> 0 (0 critical, 0 high, 0 moderate, 0 low)**.

---

## 4. Backend Source Modifications

- `backend/package.json` — Added `"worker": "node src/worker.js"`.
- `backend/src/config/envValidator.js` — Removed `process.argv` `'test'` bypass and hardcoded fallback secrets; exact hostname loopback check (`=== 'localhost' || === '127.0.0.1'`); exported `normalizeOrigin()` & `getAllowedOrigins()`; validates `ADMIN_SECRET_KEY >= 24` in prod and `MATCH_THRESHOLD` in `[0.50, 0.99]`.
- `backend/src/config/logger.js` — Absolute `LOG_DIR`, rotation (`10 MB`, `maxFiles: 5`, `tailable: true`), scrubs MongoDB URIs, E.164 & 10-digit phones, JWTs, Bearer headers, URL/text `grant=`/`token=`/`pin=`, JSON keys, `error.stack`, and numeric vectors >50 items.
- `backend/src/config/db.js` — Bounded pool/timeouts (`maxPoolSize: 10`, `minPoolSize: 1`, `serverSelectionTimeoutMS: 5000`, `socketTimeoutMS: 45000`), exported `closeDB()`.
- `backend/src/config/queue.js` — `WORKER_MODE=external` passthrough; tracks & `.unref()`s retry timers; checks `readyState === 1`; prevents duplicate enqueue while retrying; bounded `recoverJobs(500)`; reconciles counts instead of negative decrements.
- `backend/src/app.js` — `trust proxy`, `disable('x-powered-by')`, `Permissions-Policy`, `Cache-Control: no-store`, canonical CORS, `cookieParser(process.env.COOKIE_SECRET)`, global `2mb` JSON/urlencoded limits, mounted `/api/contact`, admin-gated `/api/health`, `/api/health/ready` checks MongoDB + model load, `400`/`413` error handlers.
- `backend/src/index.js` — Loopback `HOST` default (`127.0.0.1`), `WORKER_MODE` support, scheduled daily `runBiometricCleanup()` & hourly `cleanupAbandonedUploads()`/`cleanupTempFiles()`, graceful `SIGTERM`/`SIGINT` & fatal error shutdown.
- `backend/src/middleware/authMiddleware.js` — Exact `Bearer ` prefix, ObjectId checks, enforces `invitation.revoked` / `invitation.expiresAt` both from `decoded.invitationId` AND populated `membership.invitation`, admin `studioAdmin` ownership, `verifyCSRF` checks `Origin`/`Referer` against `getAllowedOrigins()`, removed legacy OTP exemptions, added `POST:/api/contact`.
- `backend/src/middleware/uploadMiddleware.js` — Separate `upload` (`ORIGINALS_PATH`), `selfieUpload` (`FACES_PATH`, 10MB, 1 file), `chunkUpload` (`TEMP_PATH`, 10MB, 1 file), mode `0o700`, exported `imageFileFilter`.
- `backend/src/routes/authRoutes.js` — Removed `/send-otp` & `/verify-otp`; exported `guestLoginLimiter` & `adminLoginLimiter`.
- `backend/src/routes/userRoutes.js` — Added `guestLoginLimiter` to `/invitations/verify-pin` & `/invitations/redeem`; switched `/upload-selfie` to `selfieUpload.single('selfie')`.
- `backend/src/routes/mediaRoutes.js` — Added `requireAuthorizedPhotoAccess` to `/thumbnail`.
- `backend/src/routes/adminRoutes.js` — Route-scoped `express.raw({ type: 'application/octet-stream', limit: '10mb' })` + `chunkUpload` on PATCH chunk route.
- `backend/src/models/EventInvitation.js` — Removed hardcoded default `pinHash: defaultHashPin('123456')`.
- `backend/src/models/UploadSession.js` — Removed duplicate `expiresAt` key.
- `backend/src/models/GuestMatchSession.js` — Unique `{ user: 1, event: 1 }` index.
- `backend/src/models/Photo.js` — Added `processingStartedAt`, removed duplicate `{ event: 1 }` index.
- `backend/src/services/storageService.js` — Removed `DOWNLOAD_SECRET || JWT_SECRET` fallback; dynamic `getBaseDir()`; canonical `resolveStoredPath()` with `realpathSync` symlink containment; 64-hex signature guard before `timingSafeEqual`.
- `backend/src/services/photoAuthorizationService.js` — ObjectId checks; admin `studioAdmin` check; enforces `requireMatch` for guests; always validates live cosine similarity against `getMatchThreshold()`; scopes `PhotoFace.find()` by `event`.
- `backend/src/services/faceService.js` — `isLoaded()`/`getLoadError()`; `loadModels()` rethrows on error; `detectFaces()` throws on missing/corrupt input; Sharp `.rotate()` before dimension measurement & resizing; cached `canvas` import; explicit `SsdMobilenetv1Options({ minConfidence: 0.78, maxResults: 50 })`; `isUniformImage()` stdev `< 4.0` guard; tensor/canvas cleanup in `finally`.
- `backend/src/services/photoService.js` — Streaming `computeFileSha256()`; `{ alreadyClaimed, previousStatus }` support; writes exclusively to `PhotoFace` (`$unset: { faces: 1 }`); `eventDoc.reconcileCounts()`; cursor-based `migrateLegacyFaces()`.
- `backend/src/utils/imageValidator.js` — `try/finally` fd close; `ALLOWED_FORMATS = {'jpeg','png','webp'}`; `{ removeOnFail, maxFileSize }`.
- `backend/src/utils/resourceMonitor.js` — Updated `HOSTING_LIMITS` to VPS profile (`2 vCPU`, `4096 MiB`, `75 GB`).
- `backend/src/controllers/authController.js` — Removed OTP logic; `adminLogin` accepts ONLY pre-provisioned `role: 'admin'` accounts; 12h admin JWT; omits raw JWT from JSON body.
- `backend/src/controllers/mediaController.js` — `requireMatch: true` on `getThumbnail`; uses `resolveStoredPath()`; dynamic `Content-Type`; `Cache-Control: private, no-store`; verifies `?grant=` if supplied.
- `backend/src/controllers/downloadController.js` — `resolveStoredPath()`; ObjectId/ownership checks; cursor over `PhotoFace` + legacy fallback; `new ZipArchive({ store: true })`; concurrency cap `2`; safe error & abort handling.
- `backend/src/controllers/adminController.js` — Ownership check on all handlers; ObjectId validation; read-only aggregation on `getEventIngestionStatus`; returns basename `filename` (never `originalPath`); resets attempts on retry; magic-byte validation on `uploadPhotos`.
- `backend/src/controllers/invitationController.js` — Ownership checks; requires high-entropy `token` (`>= 16 chars`); generic 404 anti-enumeration; min 6-char custom PIN; atomic `expiresAt`/`lockoutUntil`/`maxUses`; revokes memberships on `regenerateInvitation`; `redeemInvitation` requires PIN & refuses revoked reactivation; omits raw JWT from JSON.
- `backend/src/controllers/uploadController.js` — Ownership checks; strict `size`/`chunkSize`/`totalChunks` consistency; per-`uploadId` mutex + async `fs.promises`; exact chunk length validation; atomic `assembling` lock; streaming SHA-256; `EXDEV`-safe move; orphaned `.part` cleanup (>24h).
- `backend/src/controllers/userController.js` — `uploadSelfie` enforces ObjectId + published event + active membership + magic-byte validation + `finally` unlink; `getMyPhotos` uses cursor + partial-migration union fallback.
- `backend/scripts/createAdmin.js` — Removed raw `MONGODB_URI`/phone stdout logging; `{ returnDocument: 'after' }`.
- `backend/scripts/benchmark_face_pipeline.js` — Removed misleading "100% TPR / 0% FPR" production claims; updated VPS profile.

---

## 5. Frontend Source Modifications

- `frontend/next.config.ts` — `poweredByHeader: false`, `formats: ['image/webp']`, `dangerouslyAllowSVG: false`, removed `trycloudflare.com`, prod-only `remotePatterns`, strict CSP (`connect-src`/`img-src` without duplicated `'self'`), `Cache-Control: private, no-store` on sensitive routes.
- `frontend/public/sw.js` — `CACHE_NAME = 'sidana-studios-static-v2'` (purges v1); strict public static asset allowlist only (never caches HTML, `/invite/*`, `/dashboard`, `/admin`, `/access-photos`, `/api/*`, `/uploads/*`, or query strings).
- `frontend/public/manifest.json` — Theme `#FAF7F2` / `#B95F2C`, `start_url: "/"`.
- `frontend/src/lib/api.ts` — Exported `getApiBaseUrl()`, exact hostname checks, `timeout: 30000`.
- `frontend/src/app/layout.tsx` — Removed outer `<main>` (eliminated nested `<main>` tags), mounted global `<Toaster position="top-center" />`.
- `frontend/src/app/globals.css` — `overflow-x: clip`, touch-device cursor hide, `prefers-reduced-motion`.
- `frontend/src/components/CustomCursor.tsx` — Disabled on touch/coarse pointers, ref + `translate3d`, starts `opacity: 0`.
- `frontend/src/components/PWAProvider.tsx` — `useSyncExternalStore` online status, dismissible `X` button persisted in `sessionStorage`, listener cleanup.
- `frontend/src/components/AIExperience.tsx` — Full invite link token validation, `htmlFor`/`id`, PIN show/hide toggle, timer cleanup.
- `frontend/src/components/Navbar.tsx` — Passive scroll listener, `aria-expanded`, `Escape` handler, body scroll lock, 44x44 hamburger button.
- `frontend/src/components/Footer.tsx` — 40x40 mobile social touch targets.
- `frontend/src/app/page.tsx` — Removed unnecessary `'use client'`.
- `frontend/src/app/access-photos/page.tsx` — Full `?token=` invite link enforcement, `htmlFor`/`id`, PIN eye toggle (removed `e.g. 123456`), role-aware redirect, timer cleanup.
- `frontend/src/app/invite/[code]/page.tsx` — `encodeURIComponent`, eliminated `setState`-in-`useEffect`, `htmlFor`/`id`, PIN toggle, timer cleanup, aligned badge below logo.
- `frontend/src/app/dashboard/page.tsx` — **Explicit unchecked affirmative biometric consent checkbox** (disabled submit until checked); auth redirect to `/access-photos`; fixed `resolveMediaUrl` `/api/api` bug; revoked object URLs & cleaned camera streams; `-scale-x-100` mirror; Cancel/Logout buttons on Step 1; full invite link + PIN on redeem; `?eventId=` fallback download; lightbox keyboard/prev/next/scroll-lock/`role="dialog"`; replaced `window.location.href` with `router.push('/')`; aligned badge below logo.
- `frontend/src/app/admin/page.tsx` — Defaults `isAdminLoggedIn=false` + `checkingAuth` loader (zero flash!); stops polling on logout; ref-locked upload queue (`MAX_CONCURRENT_UPLOADS = 2`) with real `/status` resume & throttled progress; displays `filename` instead of `originalPath`; Logout, Archive Event, Revoke Membership actions; in-app modals replacing `window.prompt`/`confirm`; persistent one-time credential box; custom PIN/alphanumeric/expiry fields; displays `m.user?.name` instead of phone; 0 ESLint errors.
- `frontend/src/app/contact/page.tsx` — Wired to real `POST /api/contact` with loading/error states and `htmlFor`/`id` labels.
- `frontend/src/app/about/page.tsx` — Added `id="faqs"` anchor and `aria-expanded`.
- `frontend/src/app/gallery/page.tsx` — Removed unused import, added lightbox scroll lock & `role="dialog"`.
- `frontend/src/app/services/page.tsx` — Removed unused `lg:flex-row-reverse`.
- `frontend/src/app/privacy-policy/page.tsx` — Added 7–14 day backup snapshot disclosure & accurate grant wording.

---

## 6. Infrastructure, Env Templates & Documentation

- `nginx/nginx.conf` — Loopback upstreams (`127.0.0.1:5000`, `127.0.0.1:3000`), `http2 on;`, `proxy_request_buffering off;`, route-specific upload limits, `/_next/static/` immutable caching, `/uploads` & `/logs` blocked, security headers.
- `backend/.env.example`, `.env.production.example`, `frontend/.env.example` — Fully synchronized with current runtime variables.
- `docs/DISASTER_RECOVERY.md` — Removed Docker/Redis/BullMQ instructions; documented PM2 + MongoDB Atlas + private local storage recovery.
- `.gitignore`, `backend/.gitignore`, `backend/.dockerignore` — Excluded `.tmp_test_db/` (`304 MB`), logs, uploads, and `.env` files.

---

## 7. Test Suite Updates

- Updated `worker_lifecycle.test.js`, `face_recognition_calibration.test.js`, `auth_security.test.js`, `upload_validation.test.js`, `invitation_pin_auth.test.js`, and `phase2_integration.test.js` to exercise real production code and reflect hardened security contracts (removed default PIN, pre-provisioned admin required, generic anti-enumeration messages).
- Added `backend/test/post_remediation_security.test.js` (18 cases).
