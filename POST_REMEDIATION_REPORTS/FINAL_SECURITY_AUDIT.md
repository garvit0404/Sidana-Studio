# Sidana Studios — Final Security Audit (Post-Remediation)

**Date:** December 20, 2026  
**Baseline:** `AUDIT_REPORTS/SECURITY_AUDIT_REPORT.md` & `AUDIT_REPORTS/PRIORITIZED_FIXES.md`  
**Automated Verification:** `npm test` **120 / 120 PASS** (exit 0), Frontend `npm run lint` **0 errors, 0 warnings**, `npx tsc --noEmit` **0 errors**, `next build` **13/13 PASS**.

---

## 1. Executive Summary

All **11 Critical (P0)** findings from the December 20, 2026 baseline audit have been **fixed in source code and verified** with automated regression tests, dependency audits, and headless Chromium verification. All **16 High (P1)** code/config findings have been resolved except **real-photo AI accuracy calibration** (explicitly **BLOCKED** pending consented wedding photographs) and **production VPS load verification** (**BLOCKED** pending Ubuntu 24.04 VPS provisioning).

---

## 2. Critical (P0) Remediation Verification

| ID | Original Vulnerability | Status | Evidence |
|---|---|---|---|
| **P0-1** | Next.js `16.2.4` critical RCE/SSRF; `AVIF`/`SVG` enabled | **FIXED AND VERIFIED** | Upgraded to `next@16.5.3`; `dangerouslyAllowSVG: false`; `formats: ['image/webp']`; frontend prod `npm audit --omit=dev` = **0 vulns**. |
| **P0-2** | Backend critical prod CVEs | **FIXED AND VERIFIED** | Upgraded `mongoose@9.13.6`, `express@5.3.0`, `express-rate-limit@8.7.6`, `multer@2.5.0`, `sharp@0.35.6`, `archiver@8.0.0`; backend prod audit = **0C / 0H / 3M**. |
| **P0-3** | `envValidator` `argv` `'test'` bypass & fallback secrets | **FIXED AND VERIFIED** | Removed `argv` check & fallbacks; `post_remediation_security.test.js` Test 1 (`http://evil-localhost.attacker.com` + missing `JWT_SECRET` throw). |
| **P0-4** | `adminLogin` promotes arbitrary `phone` to `admin` | **FIXED AND VERIFIED** | Pre-provisioned `role: 'admin'` lookup only; `post_remediation_security.test.js` Test 2 returns `401` and creates no admin record. |
| **P0-5** | Intra-event thumbnail IDOR (`requireMatch: false`) | **FIXED AND VERIFIED** | `mediaController.js` sets `requireMatch: true`; `post_remediation_security.test.js` Test 3 blocks unmatched same-event & cross-event thumbnails (`403`). |
| **P0-6** | `storageService` bypassed on live media/download paths | **FIXED AND VERIFIED** | All file access routed through `storageService.resolveStoredPath()` with `realpathSync` symlink containment; Tests 9 & 11 pass. |
| **P0-7** | Service worker caches sensitive routes & tokens | **FIXED AND VERIFIED** | `sw.js` bumped to `v2` (purges `v1`); strict static allowlist excludes `/invite`, `/dashboard`, `/admin`, `/access-photos`, `/api/`, query strings; Test 18 passes. |
| **P0-8** | Short `code` bypasses high-entropy invite `token` | **FIXED AND VERIFIED** | `previewInvitation`, `verifyPinAndLogin`, `redeemInvitation` require `token` (`>= 16 chars`); Test 5 rejects code-only login (`400`). |
| **P0-9** | `redeemInvitation` skips PIN / lockout / reactivates revoked membership | **FIXED AND VERIFIED** | Requires PIN + atomic lockout; refuses `status: 'revoked'` reactivation; Test 6 returns `400` (no PIN) & `403` (revoked). |
| **P0-10** | Unthrottled duplicate `/api/user/invitations/verify-pin` | **FIXED AND VERIFIED** | `guestLoginLimiter` attached to both `/verify-pin` and `/redeem` in `userRoutes.js`. |
| **P0-11** | Hardcoded biometric `consentGiven: 'true'` in UI | **FIXED AND VERIFIED** | `dashboard/page.tsx` renders unchecked checkbox; submit disabled until checked; browser E2E confirmed `{ exists: true, checked: false, submitDisabled: true }`. |

---

## 3. High & Medium Security Hardening Highlights

- **CORS & CSRF:** Canonical `getAllowedOrigins()` enforced by both CORS and CSRF (`Origin` or `Referer`). Cross-origin mutation rejected (`403`, Test 12).
- **Session Lifecycle:** Raw JWT removed from JSON bodies; HttpOnly cookie only; `requireAuthentication` checks `invitation.revoked`/`expiresAt` on BOTH `decoded.invitationId` AND populated `membership.invitation` (Test 7 returns `401`). Admin sessions tightened to 12h.
- **Health Diagnostics:** Detailed `/api/health` gated behind authenticated `admin` (Test 17: `401` unauth, `403` guest, `200` admin). Public `/api/health/live` and `/api/health/ready` leak zero internals.
- **Upload Hardening:** Dedicated `FACES_PATH` (`selfieUpload`, 10MB, 1 file) and `TEMP_PATH` (`chunkUpload`, 10MB); strict magic-byte validation (`jpeg`/`png`/`webp`), `size`/`chunkSize`/`totalChunks` consistency, atomic `assembling` lock, streaming SHA-256, concurrent `/complete` creates exactly 1 `Photo` (Test 10).
- **Bulk Download:** `new ZipArchive({ store: true })` eliminates CPU-pegging zlib level-9 compression on JPEGs; concurrency cap `2`; stream error & disconnect abort handling (Test 9).
- **Legacy OTP Removal:** `/api/auth/send-otp` and `/api/auth/verify-otp` return `404` even with valid CSRF headers (Test 5).
- **Admin Ownership:** Every event, invitation, membership, and upload handler enforces `studioAdmin: req.user._id` (Test 4 blocks Admin A from Event B with `404`).
- **Log Redaction & Prior Exposure:** Old unrotated `combined.log`/`error.log` files (root & `backend/`) were deleted locally. **If those logs or repository history were ever shared externally, treat previously logged phones/URIs as exposed and rotate DB credentials / review Git history separately.**

---

## 4. Remaining Risks & Open Items

1. **Backend Moderate Advisories (3):** `minimatch` transitive dependency via `archiver@8.0.0 -> readdir-glob@3.0.0` (ReDoS on attacker-controlled glob patterns; Sidana Studios never passes user globs to `archiver.glob()`, only explicit validated file paths via `archive.file()`).
2. **Real-Photo AI Calibration (BLOCKED):** Threshold `0.70` and `minConfidence: 0.78` have NOT been calibrated against real consented Indian wedding photographs.
3. **Production Secret Hygiene:** Local `backend/.env` exists outside Git; fresh unique 64-byte secrets MUST be generated on the VPS before launch.
4. **Placeholder Contact Details:** Verified studio phone, email, address, and legal review of Terms/Privacy text remain owner actions.
5. **Physical Devices & VPS Load:** Not yet tested on physical iOS/Android devices or Ubuntu 24.04 VPS.
