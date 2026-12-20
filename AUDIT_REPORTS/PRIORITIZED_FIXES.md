# Sidana Studios — Prioritized Fixes & Deployment Blockers

**Date:** December 20, 2026  
**Status:** Read-only audit — fixes below are **recommended**, NOT yet applied.

---

## P0 — Critical Deployment Blockers (Must Fix Before Staging or Production)

| ID | Issue | File(s) & Lines | Recommended Fix |
|---|---|---|---|
| **P0-1** | Next.js `16.2.4` critical RCE/SSRF CVEs (`AVIF` & `SVG` enabled!) | `frontend/package.json:16`, `frontend/next.config.ts:6,10` | Upgrade `next` to patched version (`> 16.4.4`), set `dangerouslyAllowSVG: false`, remove `'image/avif'` until verified patched. |
| **P0-2** | Backend critical prod CVEs (`mongoose`, `mongodb`, `proxy-addr`, `cross-spawn`) | `backend/package.json`, `backend/package-lock.json` | Upgrade `mongoose`, `express`/`proxy-addr`, `sharp`, `multer` carefully; re-run full test suite. |
| **P0-3** | `envValidator.js` `argv` `'test'` bypass loads hardcoded secrets | `backend/src/config/envValidator.js:38–50` | Remove `process.argv` substring check and hardcoded fallback secrets. Require explicit `NODE_ENV=test` with env vars from test script. |
| **P0-4** | `adminLogin` promotes arbitrary `phone` to `role: 'admin'` | `backend/src/controllers/authController.js:271–278` | Bind admin login strictly to pre-seeded admin identity (do not accept arbitrary `phone` to elevate privileges). |
| **P0-5** | Intra-event thumbnail IDOR (`requireMatch: false`) | `backend/src/controllers/mediaController.js:15–20`, `backend/src/services/photoAuthorizationService.js:82` | Enforce `requireMatch: true` for guests on thumbnails too (bypass only for `admin`/`photographer`). |
| **P0-6** | `storageService.getFilePath()` bypassed on live media/download paths | `backend/src/controllers/mediaController.js:22,52,82`, `backend/src/controllers/downloadController.js:27,146` | Route every file read/stream/download through `storageService.getFilePath(storageKey)`. |
| **P0-7** | Service worker caches `/invite/[code]?token=...`, `/dashboard`, `/admin` | `frontend/public/sw.js:40–66` | Bypass caching for `/invite/`, `/dashboard`, `/admin`, `/access-photos`, and any URL with query strings. |
| **P0-8** | Human-readable `code` bypasses high-entropy invite `token` | `backend/src/controllers/invitationController.js:291,360` | Require verified `token` (`tokenHash`) on guest preview/login; remove code-only fallback or enforce globally unique high-entropy codes. |
| **P0-9** | `redeemInvitation` skips PIN, ignores lockout, reactivates revoked memberships | `backend/src/controllers/invitationController.js:596,618` | Require PIN + atomic lockout; refuse to overwrite `status: 'revoked'` memberships. |
| **P0-10** | Unthrottled duplicate endpoint `POST /api/user/invitations/verify-pin` | `backend/src/routes/userRoutes.js:12` | Remove duplicate route or attach `guestLoginLimiter`. |
| **P0-11** | Frontend hardcodes biometric `consentGiven: 'true'` without opt-in checkbox | `frontend/src/app/dashboard/page.tsx:253` | Add unchecked affirmative consent checkbox and require it before submitting selfie. |

---

## P1 — High Priority (Fix Before Staging / Production Release)

| ID | Issue | File(s) & Lines | Recommended Fix |
|---|---|---|---|
| **P1-1** | Missing `app.set('trust proxy', 1)` behind Nginx | `backend/src/app.js:14` | Add `app.set('trust proxy', 1)` so rate limiting & `req.ip` use real client IP. |
| **P1-2** | `150mb` JSON / urlencoded body limit DoS | `backend/src/app.js:49–51` | Set global `express.json({ limit: '2mb' })`; scope `express.raw({ limit: '10mb' })` strictly to chunk upload route. |
| **P1-3** | Unauthenticated `/api/health` leaks `photoId`, `eventId`, memory, env | `backend/src/app.js:113–128` | Gate detailed diagnostics behind admin auth or return minimal `{ status: 'ok' }` publicly. |
| **P1-4** | Legacy OTP endpoints active + hardcoded OTP `'123456'` outside prod | `backend/src/routes/authRoutes.js:47–48`, `backend/src/controllers/authController.js:51` | Remove legacy guest OTP endpoints & hardcoded test OTPs; stop returning raw JWTs in JSON (`authController.js:197,307`, `invitationController.js:535`). |
| **P1-5** | Cross-admin event ownership gaps | `adminController.js:284,339`, `invitationController.js:24,108,146,184,218,240,258`, `uploadController.js` | Enforce `studioAdmin: req.user._id` on every admin event/invitation/upload handler. |
| **P1-6** | `uploadSelfie` lacks `EventMembership` check, magic-byte validation, and saves to `uploads/originals/` | `backend/src/controllers/userController.js:12–90`, `backend/src/middleware/uploadMiddleware.js:11` | Use dedicated `FACES_PATH` multer config (max `10MB`, `1` file), verify `EventMembership`, run `imageValidator.validateImagePayload()`. |
| **P1-7** | Bulk ZIP `zlib: { level: 9 }` CPU exhaustion & `throw` inside EventEmitter | `backend/src/controllers/downloadController.js:135,140–143` | Use `store: true` (`zlib: { level: 0 }`) for JPEGs; handle errors via `res.destroy(err)`; cap concurrent bulk downloads to `2`. |
| **P1-8** | `nginx/nginx.conf` uses Docker hostnames (`backend-api`, `frontend`) | `nginx/nginx.conf:60,74` | Switch to `http://127.0.0.1:5000` and `http://127.0.0.1:3000`; add `proxy_request_buffering off;`, CSP, `/_next/static/` cache. |
| **P1-9** | `biometricCleanupService` & `cleanupAbandonedUploads` never scheduled | `backend/src/index.js`, `biometricCleanupService.js`, `uploadController.js:451` | Schedule daily `runBiometricCleanup()` and hourly `cleanupAbandonedUploads()` (and `cleanupTempFiles`). |
| **P1-10** | `uploadController` lacks chunk/size consistency, atomic `/complete` lock, streaming SHA-256 | `backend/src/controllers/uploadController.js:46,160,250,282,321` | Validate `totalChunks === Math.ceil(size / chunkSize)` and exact chunk lengths, lock `status: 'assembling'` atomically, check ownership on `/status`, stream SHA-256. |
| **P1-11** | `faceService.loadModels()` & `detectFaces()` swallow errors + 74.9% solid-peach false positive | `backend/src/services/faceService.js:54–56,126,156` | Fail startup if models fail to load; propagate errors instead of returning `[]`; pass explicit `SsdMobilenetv1Options({ minConfidence })`; **benchmark on real consented wedding photos!** |
| **P1-12** | Partial-migration bug hides legacy photos + unbounded `PhotoFace` memory load | `backend/src/controllers/userController.js:195–218`, `downloadController.js:109–126` | Stream `PhotoFace` with `.cursor({ batchSize: 500 }).lean()`; finish migration & drop duplicate `Photo.faces`. |
| **P1-13** | Admin upload queue race condition, broken resume, O(N) chunk cloning | `frontend/src/app/admin/page.tsx:301–496` | Rewrite queue controller with ref-locked concurrency, call `GET /uploads/:uploadId/status` on resume, throttle UI updates. |
| **P1-14** | Frontend ESLint fails (`7 errors, 14 warnings`) | `admin/page.tsx`, `dashboard/page.tsx`, `invite/[code]/page.tsx`, `PWAProvider.tsx` | Fix all `react-hooks/set-state-in-effect`, `react-hooks/refs`, `prefer-const`, and unused vars. |
| **P1-15** | `sharp`, `multer`, `axios`, `zod` high CVEs | `backend/package.json`, `frontend/package.json` | Upgrade `sharp`, `multer`, `axios`; remove unused `zod`. |
| **P1-16** | `PWAProvider` undismissable banner blocks mobile controls; `AIExperience` missing `<Toaster />` | `frontend/src/components/PWAProvider.tsx:72–85`, `frontend/src/app/layout.tsx` | Add Dismiss button (persisted in `sessionStorage`), fix undefined classes, mount `<Toaster />` in `layout.tsx`. |

---

## P2 — Medium Priority (Fix Before Production Launch)

- Add `SIGTERM`/`SIGINT` graceful shutdown (`photoQueue.close()`, `mongoose.connection.close()`) and `unhandledRejection`/`uncaughtException` handlers in `backend/src/index.js`; bind `127.0.0.1`.
- Enforce `invitation.expiresAt` in `authMiddleware.js:41–46` and atomically in `atomicRedeemQuery` (`invitationController.js:422`); revoke memberships on `regenerateInvitation`.
- Enforce min 6-digit PIN in `invitationController.js:34,102` and remove default `'123456'` in `EventInvitation.js:34`.
- Enforce globally unique `code` or include `event` in lookups.
- Fix `photoService.processBatch()` counter drift, stop double-writing `Photo.faces`, use dynamic `Content-Type` (`image/png`, `image/webp`) in `mediaController.js`, stream SHA-256 in `photoService.js`.
- Fix `faceService.js` EXIF `.rotate()` for images `<= 1024px` and post-rotation `scaleX`/`scaleY`.
- Fix `logger.js`: absolute log dir, rotation (`maxsize`/`maxFiles`), redact metadata + `error.stack`, tighten phone regex; delete old logs containing unmasked phones.
- Fix `UploadSession.js` duplicate `expiresAt` key; clean `.part` files on TTL.
- Add `Content-Security-Policy` header; remove `localhost`/`trycloudflare.com` from `next.config.ts`.
- Wire `/contact` form to a real backend endpoint (or remove claim of immediate receipt); replace placeholder contact info/social links with verified studio details.
- Fix `admin/page.tsx`: default `isAdminLoggedIn` to `false`, pause 6s poll when logged out, add Logout/Archive/Revoke Membership UI, replace `window.prompt`/`window.confirm` with modals, hide `originalPath`, fix "Copy Link" UX.
- Fix `dashboard/page.tsx`: redirect unauthenticated users to `/access-photos`, revoke object URLs, cleanup camera stream on unmount, replace `mirror` with `-scale-x-100`, add Cancel button on re-scan, add lightbox keyboard nav.
- Fix `CustomCursor.tsx` (disable on touch devices, avoid `setState` on every `mousemove`).
- Add `id="faqs"` to `about/page.tsx`; add backup snapshot retention disclosure to `privacy-policy/page.tsx`; investigate uncaught exception on `/privacy-policy`.
- Remove hardcoded `DOWNLOAD_SECRET || JWT_SECRET` fallback in `storageService.js:118,135`; wire or remove unused `verifyDownloadGrant()`.
- Fix `.gitignore` & `backend/.gitignore` to exclude `.tmp_test_db/` (`304 MB`!).
- Fix `backend/scripts/createAdmin.js:11` (don't log `MONGODB_URI`!).
- Add `try/catch` around `Event.findById` / `Photo.findById` invalid ObjectId `CastError` handling.
- Update `queue.js` retry timer (`.unref()`, clear on shutdown) and prevent negative `processingCount`.
- Separate PM2 AI worker process from HTTP API process so pure-JS TF.js doesn't block HTTP traffic (or benchmark `@tensorflow/tfjs-node` on Ubuntu 24.04).

---

## P3 — Low Priority (Cleanup & Polish)

- Remove nested `<main>` tags from all 11 pages (keep only in `layout.tsx`).
- Increase footer social icon touch targets from `32×32px` to `44×44px`; add `htmlFor`/`id` to form inputs; add `prefers-reduced-motion` rules.
- Delete unused images (`hero-1..4.png`, `2.51 MB`) and unused SVGs (`file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`).
- Replace Western stock hero photos with authentic Indian wedding photography matching alt text.
- Remove unused frontend deps (`shadcn-ui`, `sharp`, `zod`, `react-hook-form`, `@hookform/resolvers`, `clsx`, `tailwind-merge`).
- Delete dead backend files (`redis.js`, `smsService.js`, `photoWorker.js`, 0-byte `ssd_mobilenetv1.json`, stale `docs/DISASTER_RECOVERY.md`, root `check_ssr.mjs`).
- Fix `manifest.json` theme colors (`#FAF7F2` / `#B95F2C`).
- Update `resourceMonitor.js` limits for VPS (`2 vCPU / 4 GB / 75 GB`), clean leftover `backend/uploads/` test files, sync `.env.production.example` (`STORAGE_DRIVER`, `PIN_SECRET`, `ADMIN_SECRET_KEY`).
- Refactor `auth_security.test.js` & `upload_validation.test.js` to import real production functions instead of copy-pasting helpers.
- Fix `access-photos` PIN placeholder (`e.g. 123456`).
