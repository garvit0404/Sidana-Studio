# Sidana Studios — Security Audit & Regression Report

**Date:** December 20, 2026  
**Framework:** OWASP Top 10 (2021) + Biometric Privacy Controls  
**Overall Security Posture:** **NOT READY FOR STAGING OR PRODUCTION** (11 Critical, 16 High findings remaining)

---

## 1. Previous Security Findings — Regression Verification Matrix

| # | Previous Finding | Status | Verified Implementation Evidence |
|---|---|---|---|
| **1** | Unconditional / overly permissive CORS | **Fixed and verified** | `backend/src/app.js:25–45` enforces strict allowlist (`FRONTEND_URL` + `ALLOWED_ORIGINS`; rejects unapproved origins with HTTP 403). Verified by `security_remediation_regression.test.js` Tests 1–3. *Minor note: `!origin` allowed (expected for same-origin/health); trailing slashes not normalized.* |
| **2** | Cross-event thumbnail IDOR | **Partially fixed** | Cross-event (`Event A` guest → `Event B` photo ID) **IS blocked** via `photoAuthorizationService.js:40–44`. **HOWEVER**, `mediaController.js:15–20` passes `requireMatch: false` on `getThumbnail`, so **intra-event IDOR remains critical**: any Event A guest can view thumbnails of ALL unmatched private photos in Event A! |
| **3** | Consent validation bypass (`|| true`) | **Partially fixed** | Backend `userController.js:22` now enforces strict `consentGiven === true \|\| consentGiven === 'true'`. **HOWEVER**, frontend `dashboard/page.tsx:253` **hardcodes `formData.append('consentGiven', 'true')`** with no unchecked opt-in checkbox! |
| **4** | Insecure fallback JWT / signing secrets | **Partially fixed** | Removed from most controllers, **BUT** `envValidator.js:38–50` contains hardcoded hex secrets + `ADMIN_SECRET_KEY` activated whenever ANY `process.argv` entry contains `'test'` (live-reproduced!). Also `storageService.js:118,135` falls back to `JWT_SECRET`, `app.js:47` falls back to `JWT_SECRET`, and `EventInvitation.js:34` defaults `pinHash` to `'123456'`. |
| **5** | Sensitive `.env`, test data, or log files in repo | **Still vulnerable** | Neither `.gitignore` nor `backend/.gitignore` excludes `.tmp_test_db/` (**304.08 MB** WiredTiger DB inside `backend/.tmp_test_db/`!). Existing `backend/combined.log` has **24 unmasked phone numbers** and **107 absolute paths**; root `combined.log` has **4 unmasked phones**. `backend/uploads/` holds leftover test artifacts (`9` originals, `209` previews, `209` thumbnails). |
| **6** | JWT storage security concerns (localStorage) | **Partially fixed** | Frontend `api.ts` stopped reading/storing JWT in `localStorage` and uses HttpOnly `sidana_session` cookie. **HOWEVER**, backend `authController.js:197,307` and `invitationController.js:535` **still return raw JWT `token` in JSON response bodies**. |
| **7** | Invitation expiration and race conditions | **Partially fixed** | `verifyPinAndLogin` uses atomic `$expr` check for `maxUses` and `$inc` for `failedAttempts`. **HOWEVER**, `authMiddleware.js:41–46` doesn't enforce `invitation.expiresAt` on active JWTs; `atomicRedeemQuery` (`invitationController.js:422`) omits `expiresAt`/`lockoutUntil`; `redeemInvitation` skips PIN verification and can reactivate revoked memberships; `/api/user/invitations/verify-pin` has **no rate limiter**; short `code` bypasses high-entropy `token`. |
| **8** | Upload and storage authorization weaknesses | **Still vulnerable** | `mediaController.js:22,52,82` and `downloadController.js:27,146` call `path.resolve(photo.*Path)` directly and **completely bypass `storageService.getFilePath()`**! `uploadController` omits `totalChunks`/`chunkSize`/`size` consistency checks, lacks atomic `/complete` lock, skips ownership on `/status` and `/complete`, and `adminController.uploadPhotos` / `processBatch` / `invitationController` skip `studioAdmin` event ownership! `uploadSelfie` skips `EventMembership` and magic-byte checks and writes selfies to `uploads/originals/`. |
| **9** | Incomplete S3 storage implementation | **Fixed and verified** | `storageService.js:152–158` replaces fake S3 URLs with `DisabledS3StorageDriver` which throws immediately. *Note: `verifyDownloadGrant()` is still never wired to download routes.* |
| **10** | In-process background processing reliability | **Partially fixed** | Bounded concurrency (`1`), MongoDB persistence, and restart recovery (`recoverJobs()`) exist. **HOWEVER**, missing `SIGTERM`/`SIGINT` shutdown hooks, `retry` timers survive disconnect, `recoverJobs()` can drive `processingCount` negative and loads all queued photos into RAM, `processBatch()` causes counter drift, and pure-JS TF.js takes ~11.2s/photo. |

---

## 2. Critical & High Security Vulnerabilities Detail

### CRITICAL-01: Next.js `16.2.4` Unauthenticated RCE & SSRF Advisories
- **Location:** `frontend/package.json` (`next: ^16.2.4`), `frontend/next.config.ts:6,10`
- **Evidence:** `npm audit` flags `next` (`9.3.4-canary.0 – 16.4.4`) as **Critical** with advisories including:
  - `GHSA-2xp9-vwfh-vxw4`: Unauthenticated RCE in Image Optimization API when **AVIF** is enabled (`formats: ['image/avif', 'image/webp']` is enabled!)
  - `GHSA-2464-fhr4-w9xw`: Unauthenticated RCE in Image Optimization API when **SVG** is enabled (`dangerouslyAllowSVG: true` is enabled!)
  - `GHSA-p293-qw3h-jr36`: Unauthenticated RCE on Windows-hosted servers
  - `GHSA-vcvr-r3jv-pc5j`: RCE in `next/og` ImageResponse
  - `GHSA-673q-mjm6-r5xr`: Unauthenticated RCE in `use cache` with typed arrays
  - `GHSA-cjq9-62q9-8jv4`: SSRF in Image Optimization
- **Remediation:** Upgrade `next` to patched release (`> 16.4.4`), disable `dangerouslyAllowSVG`, and remove `'image/avif'` until upgraded.

### CRITICAL-02: Backend Critical Production Dependency CVEs
- **Location:** `backend/package.json` & `backend/package-lock.json`
- **Evidence:** `npm audit --omit=dev` reports **18 vulnerabilities (4 critical, 6 high, 8 moderate)**:
  - `mongoose` (`critical`): `sanitizeFilter` bypass on `countDocuments` (`GHSA-pcrw-h46h-c93h`), prototype pollution in update casting (`GHSA-664h-wqgq-64gw`), `sanitizeProjection` bypass (`GHSA-xfcm-rmv3-crmq`).
  - `mongodb` (`critical`): SRV validation redirect (`GHSA-qmhq-mh7j-xr7c`), timeout response leak (`GHSA-77w5-j825-v4qm`).
  - `proxy-addr` (`critical`): IP spoofing via IPv4-mapped IPv6 trust subnet (`GHSA-jqcg-44mw-7w3h`) — directly affects rate limiting behind Nginx!
  - `cross-spawn` (`critical`): Windows command injection.
  - `sharp` (`high`): libvips/libheif/librsvg CVEs (`GHSA-f88m-g3jw-g9cj`, `GHSA-rgj7-g3m4-5g8c`, `GHSA-wq5f-xc86-pv6w`) — **directly exposed to untrusted uploads!**
  - `multer` (`high`): multiple DoS CVEs on crafted multipart field names & aborted uploads.
  - `body-parser` (`high`), `form-data` (`high`), `ip-address` (`high`), `brace-expansion` (`high`).
- **Remediation:** Run controlled dependency upgrades (test against MongoDB and upload/sharp tests).

### CRITICAL-03: `envValidator.js` `argv` `'test'` Bypass (Live-Reproduced)
- **Location:** `backend/src/config/envValidator.js:38–50`
- **Reproduction:** Executed `NODE_ENV=production JWT_SECRET="" node -e "... process.argv.push('/var/www/sidana-test/src/index.js'); validateEnv()"` → Output: `BYPASS_REPRODUCED NODE_ENV=test ADMIN_SECRET_KEY_LEN=24 IS_HARDCODED=true` (exit 0, no error thrown!).
- **Impact:** Any server folder, script, or arg containing `test` disables all startup secret validation and activates hardcoded credentials.
- **Remediation:** Remove `process.argv` detection and hardcoded secrets; require explicit `NODE_ENV=test` with test-only env vars supplied by the test runner.

### CRITICAL-04: `adminLogin` Privilege Escalation / Arbitrary User Promotion
- **Location:** `backend/src/controllers/authController.js:271–278`
- **Root Cause:** If an attacker knows `ADMIN_SECRET_KEY`, passing any victim `phone` in `req.body` promotes that existing user to `role: 'admin'`.
- **Remediation:** Never accept `phone` to promote an arbitrary user; bind admin login strictly to a pre-seeded admin account (or dedicated email/password + bcrypt/argon2 + optional TOTP).

### CRITICAL-05: Intra-Event Thumbnail IDOR (`requireMatch: false`)
- **Location:** `backend/src/controllers/mediaController.js:15–20`, `backend/src/services/photoAuthorizationService.js:82`
- **Impact:** Any guest authenticated to Event A can request thumbnails of **unmatched private photos belonging to other guests** in Event A, even without consenting to biometrics.
- **Remediation:** Set `requireMatch: true` on `getThumbnail` for guests (allow non-match bypass only for `admin`/`photographer`).

### CRITICAL-06: `storageService.getFilePath()` Bypassed on Live Media/Download Paths
- **Location:** `backend/src/controllers/mediaController.js:22,52,82`, `backend/src/controllers/downloadController.js:27,146`
- **Impact:** Hardened symlink/traversal checks exist only inside `storageService.js` and are **never invoked** when serving thumbnails, previews, originals, or ZIP downloads.
- **Remediation:** Pass relative storage keys through `storageService.getFilePath(key)` in both controllers and eliminate raw absolute paths.

### CRITICAL-07: Service Worker Caches Private Invitation URLs & Secret Tokens
- **Location:** `frontend/public/sw.js:40–66`
- **Impact:** GET requests to `/invite/[code]?token=<SECRET>`, `/dashboard`, `/admin`, and `/access-photos` are cached in `CacheStorage` (network-first fallback persists response even on shared devices).
- **Remediation:** Add `/invite/`, `/dashboard`, `/admin`, `/access-photos` to the bypass list and never cache responses containing query params or authenticated HTML.

### CRITICAL-08: Human-Readable `code` Bypasses High-Entropy Invitation `token`
- **Location:** `backend/src/controllers/invitationController.js:291,360`
- **Impact:** `SIDANA-<6 hex>` (24 bits) or custom codes (`VIP`, `ROYAL`) bypass the 192-bit `tokenHash` check completely, undermining the "unguessable invitation URL" guarantee. Also `code` isn't globally unique across events.
- **Remediation:** Require `token` (verified via `tokenHash`) on guest preview and login routes, or enforce high-entropy unique codes.

### CRITICAL-09: `redeemInvitation` Optional PIN & Revoked Membership Reactivation
- **Location:** `backend/src/controllers/invitationController.js:596,618`
- **Impact:** Logged-in user can omit `pin` to skip PIN verification, brute-force without lockout, or reactivate a previously revoked membership via `upsert: true`.
- **Remediation:** Mandate `pin` verification with atomic lockout, and refuse to overwrite `status: 'revoked'` memberships.

### CRITICAL-10: Unthrottled Duplicate PIN Login Endpoint
- **Location:** `backend/src/routes/userRoutes.js:12`
- **Impact:** `POST /api/user/invitations/verify-pin` bypasses `guestLoginLimiter` on `/api/auth/guest-login` (only global 300/15m IP limiter applies, enabling faster distributed/shared-code probing).
- **Remediation:** Remove the duplicate route or apply `guestLoginLimiter`.

### CRITICAL-11: Biometric Consent Hardcoded in Frontend
- **Location:** `frontend/src/app/dashboard/page.tsx:253`
- **Impact:** Frontend submits `consentGiven='true'` without requiring an explicit unchecked opt-in checkbox.
- **Remediation:** Add an unchecked affirmative consent checkbox and disable submit until checked.

---

## 3. OWASP Top 10 Summary

| Category | Status | Notes |
|---|---|---|
| **A01 Broken Access Control** | **FAIL** | Intra-event thumbnail IDOR, cross-admin tenant gaps, `redeemInvitation` reactivation, `adminLogin` phone promotion. |
| **A02 Cryptographic Failures** | **PARTIAL** | Strong HMAC-SHA256 PIN/grant hashing & constant-time checks; but `envValidator` hardcoded fallback bypass, `DOWNLOAD_SECRET \|\| JWT_SECRET`, raw JWT returned in JSON, default PIN `'123456'`. |
| **A03 Injection** | **PARTIAL** | Mongoose queries mostly parameterized, **but** `mongoose` critical `sanitizeFilter` CVEs & unvalidated `req.body` fields. |
| **A04 Insecure Design** | **FAIL** | Code-only invite lookup, fake contact form, unscheduled biometric/upload cleanup, pure-JS TF.js DoS risk on 4k weddings. |
| **A05 Security Misconfiguration** | **FAIL** | Missing `trust proxy`, `150mb` JSON limit, unauthenticated `/api/health`, missing CSP, `dangerouslyAllowSVG: true`, Docker hostnames in `nginx.conf`, `sw.js` caching private routes. |
| **A06 Vulnerable Components** | **FAIL** | `backend`: 4 critical, 6 high (prod); `frontend`: 1 critical, 8 high (prod) — including `next` RCE, `sharp`, `mongoose`, `mongodb`, `multer`, `axios`, `zod`. |
| **A07 Identification & Auth Failures** | **FAIL** | Unthrottled `/verify-pin`, legacy OTP routes with `'123456'` outside prod, expired invites accepted by `requireAuthentication`. |
| **A08 Software & Data Integrity** | **PARTIAL** | Magic-byte sniffing exists for chunked uploads, **missing** on `uploadSelfie` and legacy `uploadPhotos`. |
| **A09 Logging & Monitoring** | **PARTIAL** | Winston redaction exists, **but** misses metadata/stacks, writes unrotated logs with PII already present in `combined.log`. |
| **A10 SSRF** | **PARTIAL** | Next.js `16.2.4` Image Optimization SSRF CVE (`GHSA-cjq9-62q9-8jv4`); `coverImage` URL unvalidated. |

---

## 4. Credential & Secrets Handling Note
- `backend/.env` exists locally with 20 configured keys (never committed; ignored by `.gitignore`). Variable **values were NOT read or printed**.
- **Action Required:** Confirm `ADMIN_SECRET_KEY` (length 24 in `backend/.env`) is rotated to a unique high-entropy secret and NOT equal to any dev/test string. Also rotate all 5 signing secrets (`JWT_SECRET`, `COOKIE_SECRET`, `CSRF_SECRET`, `DOWNLOAD_SECRET`, `PIN_SECRET`) when provisioning staging and production independently.
- **Warning:** `backend/scripts/createAdmin.js:11` prints raw `MONGODB_URI` to stdout — sanitize before running against MongoDB Atlas.
