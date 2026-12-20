# Sidana Studios — Master Pre-Deployment Audit Report

**Audit Date:** December 20, 2026  
**Auditor Roles:** Senior Full-Stack Engineer, Application Security Engineer, QA Engineer, DevOps Engineer  
**Target Deployment:** DreamHost Self-Managed VPS (Ubuntu 24.04 LTS, 2 vCPU, 4 GB RAM, 75 GB NVMe SSD — Nginx + PM2 + HTTPS + Private Local Filesystem Storage, MongoDB Atlas, No Docker / No Redis)  
**Source Code Modified During Audit:** **NO** (Read-only audit; only `AUDIT_REPORTS/` created)  
**Credentials / Secrets Exposed:** **NONE**

---

## 1. Executive Summary

This report documents an independent, file-by-file, line-by-line pre-deployment audit of the **Sidana Studios** frontend (`frontend/`) and backend (`backend/`) codebase. **Prior audit reports and `LAUNCH_CHECKLIST.md` were NOT trusted as proof**; every claim was verified directly against current source code, live command execution, dependency audits, and real headless Chromium rendering across 11 viewports.

**Key Takeaway:** Previous internal reports declared the platform "PRODUCTION READY / GO" with "0 remaining blockers." **Our independent audit contradicts that conclusion.** While the architectural foundation (Next.js 16 + Express 5 + MongoDB + Invitation/PIN + In-Process Queue) is sound and both the production build (`next build --webpack`) and existing backend test suite (`102/102`) pass, **multiple critical security vulnerabilities, bypassed defenses, unscheduled privacy cleanup jobs, failing ESLint checks, critical dependency CVEs, and untested real-world AI accuracy/throughput limitations remain unresolved.**

---

## 2. Final Readiness Verdicts

| Stage | Verdict | Rationale |
|---|---|---|
| **Local Testing** | **CONDITIONALLY READY** | Frontend builds (`exit 0`), `tsc --noEmit` passes (`exit 0`), backend syntax checks (`43/43`, 0 errors) and automated tests (`102/102`) pass against local MongoDB. However, ESLint fails (`7 errors, 14 warnings`), PWA banner blocks mobile controls, `/contact` form is simulated, and `backend/.env` omits `FRONTEND_URL` and `TEMP_PATH`. |
| **Pre-Production Deployment (Staging)** | **NOT READY** | Blocked by Critical/High security vulnerabilities (`envValidator.js` `argv` bypass, `Next.js 16.2.4` RCE CVEs with AVIF/SVG enabled, `sw.js` caching secret invite URLs, `getThumbnail` exposing unmatched photos, `adminLogin` promoting arbitrary phone to admin, `redeemInvitation` skipping PIN, unthrottled duplicate `/api/user/invitations/verify-pin`, bypassed `storageService.getFilePath()`, missing `trust proxy`, `150mb` JSON limit, Docker hostnames in `nginx.conf`, and `mongoose`/`mongodb`/`proxy-addr` critical CVEs). |
| **Production Deployment** | **NOT READY** | Same staging blockers, plus: unscheduled biometric/upload cleanup jobs, zero real-world human-face accuracy testing (existing calibration test uses synthetic vectors and blank peach 100×100 JPEGs trigger a 74.9% false-positive face!), unverified VPS throughput (~9.3–12.4+ hrs per 3,000–4,000 photos on pure-JS TF.js), missing `SIGTERM`/`SIGINT` graceful shutdown, unrotated logs with PII, hardcoded contact details, and non-Indian stock hero photography. |

---

## 3. Repository & Architecture Overview

- **Frontend:** Next.js `16.2.4` (App Router, `reactCompiler: true`, Webpack build), React `19.2.4`, TypeScript `5`, Tailwind CSS `4`, Axios `1.15.2`, Framer Motion `12.38.0`, Lucide Icons.
- **Backend:** Node.js (local runtime `v24.13.0`, npm `11.3.0`; Dockerfiles target Node 20), Express `5.2.1` (ESM), Mongoose `9.6.1`, `@vladmandic/face-api` `1.7.15`, `@tensorflow/tfjs` `4.22.0` (pure JS, no `tfjs-node`), `sharp` `0.34.5`, `canvas` `3.2.3` (native binding), `multer` `2.1.1`, `archiver` `7.0.1`, `winston` `3.19.0`.
- **Storage & Processing:** Local private filesystem (`uploads/originals`, `uploads/thumbnails`, `uploads/previews`, `uploads/temp`, `uploads/faces`, `uploads/exports`), in-process single-concurrency JavaScript queue (`InProcessPhotoQueue`), MongoDB-backed photo states. Legacy Redis/BullMQ and SMS OTP files remain partially present.
- **Routes Audited:**
  - **Frontend (12 app routes + `_not-found`):** `/`, `/gallery`, `/services`, `/about`, `/contact`, `/privacy-policy`, `/terms`, `/access-photos`, `/invite/[code]`, `/dashboard`, `/admin`.
  - **Backend (4 route modules):** `/api/auth/*`, `/api/admin/*`, `/api/media/*`, `/api/user/*`, plus `/api/health`, `/api/health/live`, `/api/health/ready`, and `/uploads` (403 block).

---

## 4. Audit Inventory & Findings Count

### Files Inspected
- **Backend source, scripts, configs, env templates:** 44 code files + 4 config/template files + 9 model files + 16 test files = **73 files inspected** (all 43 backend JS runtime/script files syntax-checked; all `src/` files read line-by-line).
- **Frontend source, configs, public assets:** 12 pages/layouts + 10 components + `api.ts` + 6 config/public files (`next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `sw.js`, `manifest.json`, `.env.example`) + `package.json` = **30 files inspected** (all `src/` files read line-by-line).
- **Root / Infra / Docs:** `.gitignore`, `package.json`, `.env.production.example`, `nginx/nginx.conf`, `check_ssr.mjs`, `docs/DISASTER_RECOVERY.md`, `LAUNCH_CHECKLIST.md`, `FINAL_SECURITY_AUDIT.md`, `DEPLOYMENT_READINESS.md`, `TEST_RESULTS.md` = **10 files inspected**.
- **Total files directly inspected:** **113 files** (excluding `node_modules/`, `.next/`, `.tmp_test_db/`, `mongodb_data/`, and `uploads/` binary contents).

### Test Execution Summary
- **Backend automated test suite (`npm test`):** `102` evaluated by Node runner (`97` discrete scenarios + `5` parent suite blocks) — **102 PASS, 0 FAIL, 0 SKIPPED** (`208.2s`). *Note: several tests use mocks, copied helpers, synthetic embeddings, or blank solid-color JPEGs.*
- **Backend syntax check (`node --check`):** **43/43 PASS, 0 FAIL**.
- **Frontend TypeScript (`npx tsc --noEmit`):** **PASS (0 errors)**.
- **Frontend production build (`npm run build`):** **PASS (13/13 routes compiled)**.
- **Frontend ESLint (`npm run lint`):** **FAIL (7 errors, 14 warnings)**.
- **Frontend dependency audit (`npm audit`):** **FAIL (23 total: 2 critical, 11 high, 9 moderate, 1 low; prod-only: 10 total: 1 critical, 8 high, 1 moderate)**.
- **Backend dependency audit (`npm audit`):** **FAIL (19 total: 4 critical, 6 high, 9 moderate; prod-only: 18 total: 4 critical, 6 high, 8 moderate)**.
- **Headless Chromium responsive audit (11 viewports × 11 routes = 121 checks):** **121 executed** — 0 horizontal overflows, 0 broken images, **1 console exception (`/privacy-policy`)**, **2 nested `<main>` tags on 10/11 routes**, **stuck custom cursor dot on mobile/initial load**, **undismissable PWA install banner overlapping mobile CTAs/filters**, **6–7 small touch targets (`32×32`) on 320–768px**.
- **Live security reproduction checks executed:** 2 (confirmed `envValidator.js` `argv` `'test'` bypass; confirmed `faceService` 74.9% false-positive detection on solid-peach 100×100 JPEG).
- **Blocked / Untested:** Real human-photo face-recognition TPR/FPR benchmark, 3,000–4,000 photo real-DSLR load test on Ubuntu 24.04 VPS, physical iOS/Android camera capture, MongoDB Atlas live TLS/SRV connectivity, Nginx + PM2 + HTTPS end-to-end cookie/CSRF flow.

### Findings Breakdown by Severity

| Severity | Count | Key Highlights |
|---|---|---|
| **Critical (P0)** | **11** | `Next.js 16.2.4` RCE CVEs (AVIF/SVG enabled); `backend` critical CVEs (`mongoose`, `mongodb`, `proxy-addr`, `cross-spawn`); `envValidator.js` `argv` `'test'` bypass; `adminLogin` promoting arbitrary phone to admin; `getThumbnail` serving unmatched Event A photos; `storageService.getFilePath()` bypassed in `mediaController`/`downloadController`; `sw.js` caching `/invite/[code]?token=...` HTML; `invitationController.verifyPinAndLogin` & `previewInvitation` accepting short `code` without `token`; `redeemInvitation` skipping PIN & reactivating revoked memberships; unthrottled `/api/user/invitations/verify-pin`; `dashboard` hardcoded `consentGiven='true'` with no opt-in checkbox. |
| **High (P1)** | **16** | `authController` returning JWTs & test OTP `'123456'` outside prod; missing `trust proxy` (global rate-limit collapse behind Nginx); `150mb` JSON/urlencoded body limit DoS; cross-admin event ownership gaps (`uploadPhotos`, `processBatch`, invitations, uploads); `uploadSelfie` missing membership check & magic-byte check & writing to `uploads/originals/`; `downloadBulk` `zlib: 9` CPU DoS + `throw` inside EventEmitter; `nginx.conf` Docker hostnames; `biometricCleanupService` & `cleanupAbandonedUploads` never scheduled; `uploadController` non-atomic `/complete` & 100 MB RAM SHA-256; `faceService.loadModels()` swallowing errors & `detectFaces()` returning `[]` on error + 74.9% false-positive on blank peach square; `admin/page.tsx` upload queue duplicate-spawn & broken resume; unauthenticated `/api/health` exposing `photoId`/`eventId`; partial migration bug losing legacy photos; `archive` & `sharp` & `multer` & `axios` & `zod` high CVEs; ESLint failing (7 errors). |
| **Medium (P2)** | **18** | Missing `SIGTERM`/`SIGINT`/`unhandledRejection`/`uncaughtException` handlers; `EventInvitation` duplicate codes across events + default PIN `'123456'`; `UploadSession` duplicate `expiresAt` key; `Photo.faces` duplicating `PhotoFace` embeddings; `mediaController` hardcoding `Content-Type: image/jpeg`; `photoService.processBatch` counter drift; `logger.js` relative paths, no rotation, `redactFormat` ignoring metadata/stack, phone regex corrupting integers; `combined.log` containing unmasked phones; missing CSP header & `dangerouslyAllowSVG: true`; `contact/page.tsx` faked submission; `PWAProvider` undismissable banner & missing classes; `CustomCursor` visible on mobile & causing re-renders; `admin/page.tsx` `useState(true)` auth flash & 6s polling when logged out & no logout; `dashboard/page.tsx` `mirror` class missing & unrevoked blob URLs; `about/page.tsx` missing `#faqs` anchor; `faceService` EXIF orientation bug; `privacy-policy` missing backup disclosure; `304 MB` `.tmp_test_db` not gitignored. |
| **Low (P3)** | **11** | Nested `<main>` landmarks on 10/11 routes; 32×32px footer social touch targets; missing `htmlFor`/`id` labels on forms; unused images (`hero-1..4.png`, 2.51 MB) and unused SVG icons; unused frontend dependencies (`shadcn-ui`, `sharp`, `zod`, `react-hook-form`, `@hookform/resolvers`, `clsx`, `tailwind-merge`); dead backend files (`redis.js`, `smsService.js`, `photoWorker.js`, 0-byte `ssd_mobilenetv1.json`); stale docs (`DISASTER_RECOVERY.md`, `.env.production.example`, `resourceMonitor.js` shared-hosting limits); Western stock hero images vs Indian alt text; `manifest.json` dark/gold theme mismatch; `access-photos` placeholder `e.g. 123456`; `console` exception on `/privacy-policy` during isolated load. |

---

## 5. Index of All Audit Deliverables

1. [MASTER_AUDIT_REPORT.md](file:///d:/Sidana%20Studio/AUDIT_REPORTS/MASTER_AUDIT_REPORT.md) *(this document)*
2. [FRONTEND_CODE_AUDIT.md](file:///d:/Sidana%20Studio/AUDIT_REPORTS/FRONTEND_CODE_AUDIT.md)
3. [BACKEND_CODE_AUDIT.md](file:///d:/Sidana%20Studio/AUDIT_REPORTS/BACKEND_CODE_AUDIT.md)
4. [SECURITY_AUDIT_REPORT.md](file:///d:/Sidana%20Studio/AUDIT_REPORTS/SECURITY_AUDIT_REPORT.md)
5. [RESPONSIVENESS_AUDIT.md](file:///d:/Sidana%20Studio/AUDIT_REPORTS/RESPONSIVENESS_AUDIT.md)
6. [FUNCTIONAL_TEST_REPORT.md](file:///d:/Sidana%20Studio/AUDIT_REPORTS/FUNCTIONAL_TEST_REPORT.md)
7. [PERFORMANCE_AND_VPS_READINESS.md](file:///d:/Sidana%20Studio/AUDIT_REPORTS/PERFORMANCE_AND_VPS_READINESS.md)
8. [LOCAL_SETUP_GUIDE.md](file:///d:/Sidana%20Studio/AUDIT_REPORTS/LOCAL_SETUP_GUIDE.md)
9. [ENVIRONMENT_VARIABLES.md](file:///d:/Sidana%20Studio/AUDIT_REPORTS/ENVIRONMENT_VARIABLES.md)
10. [PRIORITIZED_FIXES.md](file:///d:/Sidana%20Studio/AUDIT_REPORTS/PRIORITIZED_FIXES.md)
11. [PRE_PRODUCTION_CHECKLIST.md](file:///d:/Sidana%20Studio/AUDIT_REPORTS/PRE_PRODUCTION_CHECKLIST.md)
12. [TEST_EXECUTION_LOG.md](file:///d:/Sidana%20Studio/AUDIT_REPORTS/TEST_EXECUTION_LOG.md)
