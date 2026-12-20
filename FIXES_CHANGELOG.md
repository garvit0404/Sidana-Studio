# SIDANA STUDIOS — CONSOLIDATED FIXES CHANGELOG

**Date:** November 23, 2026  
**Auditor / Architect:** Principal Full-Stack Engineer & Application Security Specialist  
**Release:** V1.0 Production Readiness & Security Hardening  
**Target Architecture:** Node.js 20+ Express + Next.js 16 + MongoDB 7.0+ (In-Process Processing, Zero Redis, Zero BullMQ)

---

## 1. INVENTORY OF MODIFIED & CREATED FILES

| # | File Path | Status | Primary Purpose / Remediation Area |
|---|---|---|---|
| **1** | `backend/src/config/envValidator.js` | **Created** | Comprehensive startup environment validation, entropy checks, placeholder detection. |
| **2** | `backend/src/services/photoAuthorizationService.js` | **Created** | Unified authorization engine enforcing cross-event IDOR defense, publication gate, and face matching. |
| **3** | `backend/test/security_remediation_regression.test.js` | **Created** | Dedicated regression suite covering CORS, IDOR, affirmative consent, path traversal, atomic concurrency. |
| **4** | `backend/.gitignore` | **Created** | Ignore node_modules, .env, and local uploads while preserving directory structures. |
| **5** | `backend/.dockerignore` | **Created** | Docker build exclusions for clean packaging. |
| **6** | `.gitignore` | **Created** | Root Git exclusions for node_modules, build artifacts, and sensitive files. |
| **7** | `backend/.env.example` | **Created** | Sanitized template with documented variables and placeholder-free examples. |
| **8** | `frontend/.env.example` | **Created** | Template for Next.js frontend variables. |
| **9** | `backend/src/app.js` | **Modified** | Hardened CORS whitelist, removed fallback wildcard, added `/api/health/live` & `/ready` probes. |
| **10** | `backend/src/controllers/mediaController.js` | **Modified** | Delegated thumbnails, previews, originals, and grants to `photoAuthorizationService`. |
| **11** | `backend/src/routes/mediaRoutes.js` | **Modified** | Updated route parameter schemes and authorization guards. |
| **12** | `backend/src/controllers/downloadController.js` | **Modified** | Routed single and bulk downloads through `photoAuthorizationService` and publication gates. |
| **13** | `backend/src/controllers/userController.js` | **Modified** | Eliminated boolean consent bypass; enforced strict affirmative consent before selfie ingestion. |
| **14** | `backend/src/middleware/authMiddleware.js` | **Modified** | Exact auth endpoint matching for CSRF, Origin/Referer check, delegate to photoAuthorizationService. |
| **15** | `backend/src/models/EventInvitation.js` | **Modified** | Removed fallback PIN secrets, enforced keyed HMAC-SHA256, added lockout and attempt fields. |
| **16** | `backend/src/controllers/invitationController.js` | **Modified** | Atomic PIN lockout ($inc), atomic single-use counter ($expr), unique guest identity generation. |
| **17** | `backend/src/services/storageService.js` | **Modified** | Canonical path traversal containment check; replaced fake S3 driver with DisabledS3StorageDriver. |
| **18** | `backend/src/models/UploadSession.js` | **Modified** | Added `expiresAt` (24h) and chunk tracking fields. |
| **19** | `backend/src/controllers/uploadController.js` | **Modified** | Chunk magic byte validation, session ownership check, size boundary enforcement, cleanup job. |
| **20** | `frontend/src/lib/api.ts` | **Modified** | Removed localStorage token reading and Bearer header injection; enabled `withCredentials: true`. |
| **21** | `frontend/src/app/access-photos/page.tsx` | **Modified** | Removed localStorage.setItem('token'); relies on HttpOnly cookies. |
| **22** | `frontend/src/app/admin/page.tsx` | **Modified** | Removed localStorage.setItem('token'); relies on HttpOnly cookies. |
| **23** | `frontend/src/app/invite/[code]/page.tsx` | **Modified** | Removed localStorage.setItem('token'); relies on HttpOnly cookies. |
| **24** | `frontend/src/components/AIExperience.tsx` | **Modified** | Removed localStorage.setItem('token'); relies on HttpOnly cookies. |
| **25** | `frontend/src/app/dashboard/page.tsx` | **Modified** | Added CacheStorage and offline cache clearing upon logout. |
| **26** | `frontend/next.config.ts` | **Modified** | Configured security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`). |
| **27** | `backend/test/storage_service.test.js` | **Modified** | Loaded dotenv configuration and deterministic test secrets. |
| **28** | `backend/test/in_process_queue_recovery.test.js` | **Modified** | Added pre-test database purging and try/finally queue shutdown. |

---

## 2. DETAILED SUMMARY OF CHANGES BY COMPONENT

### A. Core Backend & Middleware
- **`backend/src/config/envValidator.js`:**
  - Validates all mandatory environment variables on startup.
  - Checks key entropy ($\ge 32$ chars for secrets, $\ge 16$ chars for admin credentials).
  - Explicitly rejects known placeholder strings (`change_this_to_a_secure_random_key_in_production`) in production.
- **`backend/src/app.js`:**
  - Replaced permissive CORS callback (`callback(null, true)`) with strict origin matching.
  - In production, only origins matching `FRONTEND_URL` and `ALLOWED_ORIGINS` are accepted; all others receive HTTP 403.
  - Development origins (`localhost:3000`) are rejected when `NODE_ENV === 'production'`.
  - Added dedicated `/api/health/live` and `/api/health/ready` endpoints.
- **`backend/src/middleware/authMiddleware.js`:**
  - Replaced substring matching in `verifyCSRF` with `EXACT_AUTH_ENDPOINTS` set.
  - Added Origin and Referer verification against allowed origins for all state-changing mutations.
  - Updated `requireAuthorizedPhotoAccess` to delegate directly to `photoAuthorizationService`.

### B. Authorization & Media Security
- **`backend/src/services/photoAuthorizationService.js`:**
  - Implemented 5-tier centralized verification:
    1. Photo existence in MongoDB.
    2. Cross-event matching: `photo.event.toString() === eventId.toString()`.
    3. Event publication gate: `event.isPublished === true`.
    4. Active membership verification via `EventMembership`.
    5. Biometric face match verification ($\ge 0.70$ cosine similarity) with active 30-day retention bounds.
  - Admin users receive master download authorization while maintaining cross-event integrity.
- **`backend/src/controllers/mediaController.js` & `backend/src/routes/mediaRoutes.js`:**
  - Refactored `getThumbnail`, `getPreview`, `getOriginal`, and `createDownloadGrant` to utilize `photoAuthorizationService`.
- **`backend/src/controllers/downloadController.js`:**
  - Refactored `downloadSingle` to verify authorization through `photoAuthorizationService`.
  - Refactored `downloadBulk` to enforce active event membership and publication gate before creating ZIP archives.

### C. Biometrics & Privacy
- **`backend/src/controllers/userController.js`:**
  - Fixed consent bypass: replaced `consentGiven === 'true' || consentGiven === true || true` with `consentGiven === true || consentGiven === 'true'`.
  - Rejects missing or false consent with HTTP 400 before reading selfie or touching face-api.
  - Immediately unlinks temporary uploaded file on missing consent.
  - Enforces 30-day retention on facial vectors.
  - Implemented `revokeBiometricConsent` to immediately purge facial vectors and match sessions.

### D. Authentication & Guest Access
- **`backend/src/models/EventInvitation.js`:**
  - Removed hardcoded fallback PIN secrets; requires `process.env.PIN_SECRET`.
  - Added fields: `failedAttempts`, `lockedUntil`, `maxUses`, `usedCount`, `assignedRole`.
- **`backend/src/controllers/invitationController.js`:**
  - Implemented atomic PIN failure lockout using `$inc: { failedAttempts: 1 }`.
  - Implemented atomic usage limit checks using `findOneAndUpdate` with `$expr: { $lt: ['$usedCount', '$maxUses'] }`.
  - Generates unique guest phone identities (`guest_${invitation._id}_${randomHex}`) to prevent MongoDB unique key collisions.
  - Removed fallback JWT secret string in token issuance.

### E. Storage & Ingestion Hardening
- **`backend/src/services/storageService.js`:**
  - Implemented canonical path containment check in `LocalStorageDriver.getFilePath(key)`: resolves canonical base directory and verifies `resolvedPath.startsWith(canonicalBase + path.sep)`. Rejects `..`, null bytes, and absolute paths.
  - Replaced fake S3 driver with `DisabledS3StorageDriver` that throws an explicit configuration error.
  - Removed fallback download secret strings.
- **`backend/src/models/UploadSession.js` & `backend/src/controllers/uploadController.js`:**
  - Added `expiresAt` (24h TTL) to upload sessions.
  - Enforced session ownership checks (`session.uploadedBy === req.user._id`).
  - Implemented magic byte sniffing on Chunk 0 (verifies JPEG, PNG, or WebP binary signatures).
  - In `completeUpload`: verified assembled file size matches declared size and executed Sharp validation before database insertion.

### F. Frontend Hardening
- **`frontend/src/lib/api.ts`:**
  - Removed all `localStorage.getItem('token')` reading and `Authorization: Bearer` injection.
  - Enabled `withCredentials: true` across all Axios/fetch instances so auth relies solely on HttpOnly `sidana_session` cookies.
- **Page Components (`access-photos`, `admin`, `invite/[code]`, `AIExperience`):**
  - Removed `localStorage.setItem('token', data.token)`.
- **`frontend/src/app/dashboard/page.tsx`:**
  - Added `caches.delete()` in `handleLogout` to purge any cached client responses.
- **`frontend/next.config.ts`:**
  - Added security headers: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`.

---

## 3. BACKWARD COMPATIBILITY & ARCHITECTURAL INTEGRITY

1. **Zero Architecture Rewrite:** All remediations were performed strictly within the existing Next.js, Express, and MongoDB codebase.
2. **Zero Paid Cloud Dependencies:** No Redis, BullMQ, Kafka, AWS, or Docker runtimes are required. The application runs seamlessly on standard single-instance Linux or Windows hosts.
3. **Invitation-First Model Preserved:** Guests authenticate via Invitation Link + Keyed PIN; no mandatory SMS OTP is imposed on guests.
4. **Existing API Compatibility:** Client-side API endpoints (`/api/auth/*`, `/api/media/*`, `/api/user/*`, `/api/admin/*`) retain their expected request/response structures.
