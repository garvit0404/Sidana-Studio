# Sidana Studios — Functional & End-to-End Test Report

**Date:** December 20, 2026  
**Test Environment:** Local Windows, Node `v24.13.0`, MongoDB `7.0.14` on `127.0.0.1:27018/sidana-test`, isolated Next.js `16.2.4` build  
**Important Note on Test Honesty:** Passing unit/integration tests below are strictly qualified where tests use **synthetic embeddings, blank solid-color JPEGs, direct DB seeding, or duplicated helper functions** rather than real API calls or real human photography.

---

## 1. Admin Workflow Scenarios

| ID | Scenario | Status | Evidence / Notes |
|---|---|---|---|
| ADM-01 | Admin login (`POST /api/auth/admin-login`) | **PASS** | Tested in `e2e_full_v1_launch.test.js` Step 1 & `invitation_pin_auth.test.js`. *Defect: arbitrary `phone` in body promotes existing user to admin.* |
| ADM-02 | Create event (`POST /api/admin/create-event`) | **PASS** | Tested in `e2e_full_v1_launch.test.js` Step 2. |
| ADM-03 | Bulk chunked photo upload (initiate → chunk → complete) | **PASS (Backend)** / **BLOCKED (Frontend Resume)** | Backend tested in `phase3_ingestion.test.js`. Frontend `/admin` has duplicate-spawn race condition and never calls `/status` on resume. |
| ADM-04 | Duplicate upload detection (SHA-256) | **PASS (Backend)** | Tested post-assembly in `phase3_ingestion.test.js`. Frontend does not pre-compute SHA-256 before `/initiate`. |
| ADM-05 | Real-photo face indexing & multi-face detection | **FAIL / NOT VALIDATED** | **NO test uses real human photographs.** `database_backed_processing.test.js` uses blank 100×100 solid-peach JPEGs, and live check confirmed `faceService` detected a **74.9% confidence phantom face** on a blank peach square! |
| ADM-06 | Strict publication gate | **PASS** | Tested in `e2e_full_v1_launch.test.js` Step 4 & `phase3_ingestion.test.js`. |
| ADM-07 | Generate invitation link + keyed PIN | **PASS** | Tested in `invitation_pin_auth.test.js` Test 1. |
| ADM-08 | Change PIN / Regenerate link / Revoke invitation | **PASS** | Tested in `invitation_pin_auth.test.js` Tests 5 & 8. *Note: `regenerateInvitation` does not revoke existing sessions.* |
| ADM-09 | Individual guest membership revocation | **NOT TESTED** | Endpoint exists (`PATCH /api/admin/memberships/:id/revoke`), no frontend UI and no dedicated automated test. |
| ADM-10 | Counter reconciliation & retry failed AI | **PASS** | Tested in `phase3_ingestion.test.js`. *Defect: `retryFailedPhotos` doesn't reset `processingAttempts`.* |
| ADM-11 | Admin archive event | **NOT TESTED** | Endpoint exists (`PATCH /api/admin/events/:id/archive`), no UI button and no test. |

---

## 2. Guest Workflow Scenarios

| ID | Scenario | Status | Evidence / Notes |
|---|---|---|---|
| GST-01 | Open invitation URL (`GET /api/user/invitations/preview`) | **PASS** | Tested in `invitation_pin_auth.test.js` Test 2. *Defect: code-only lookup bypasses token.* |
| GST-02 | PIN verification & HttpOnly session cookie | **PASS** | Tested in `invitation_pin_auth.test.js` Test 6 & 7. *Defect: raw JWT also returned in JSON body.* |
| GST-03 | Explicit biometric consent checkbox in UI | **FAIL** | Frontend `dashboard/page.tsx:253` hardcodes `consentGiven='true'` with no unchecked opt-in checkbox. |
| GST-04 | Selfie upload (`POST /api/user/upload-selfie`) | **PARTIAL / UNTESTED END-TO-END** | Rejection without consent is tested (`security_remediation_regression.test.js` Test 8). `e2e_full_v1_launch.test.js` Step 8 **inserts embedding directly into MongoDB** instead of calling `/upload-selfie`! |
| GST-05 | Live camera selfie capture on mobile | **NOT TESTED** | Requires physical iOS/Android device. |
| GST-06 | Real-face AI matching (selfie vs wedding photos) | **NOT TESTED** | Existing tests (`face_recognition_calibration.test.js`, `e2e_full_v1_launch.test.js`) use **synthetic vectors only**. |
| GST-07 | Private gallery retrieval (`GET /api/user/my-photos`) | **PASS (Synthetic)** | Tested in `e2e_full_v1_launch.test.js` Step 9. |
| GST-08 | Authorized thumbnail, preview & original delivery | **PASS (Synthetic)** | Tested in `e2e_full_v1_launch.test.js` Step 10 & `security_remediation_regression.test.js` Test 7. |
| GST-09 | Bulk ZIP download | **PASS (Tiny JPEG)** | Tested in `e2e_full_v1_launch.test.js` Step 11. *Defect: `zlib: 9` CPU risk on real DSLR JPEGs.* |
| GST-10 | Biometric consent revocation & purge | **PASS (API)** | Tested in `e2e_full_v1_launch.test.js` Step 12 & `phase2_integration.test.js` Scenario 12. *Defect: scheduled 30-day cleanup job is never wired.* |
| GST-11 | Contact inquiry form (`/contact`) | **FAIL** | Simulated in client state (`setSubmitted(true)`); no backend API exists. |

---

## 3. Negative & Security Test Scenarios

| ID | Scenario | Status | Evidence / Notes |
|---|---|---|---|
| NEG-01 | Incorrect PIN & 5-attempt lockout | **PASS** | `invitation_pin_auth.test.js` Tests 3 & 4 (`401` with remaining attempts, then `429` lockout). |
| NEG-02 | Rate limiting on `/api/user/invitations/verify-pin` | **FAIL** | **Missing rate limiter** in `userRoutes.js:12` (confirmed by source inspection). |
| NEG-03 | Expired invitation redemption | **PASS** | `phase2_integration.test.js` Scenario 7 & `event_invitation.test.js`. *Gap: active JWT not invalidated on expiry.* |
| NEG-04 | Revoked invitation session invalidation | **PASS** | `invitation_pin_auth.test.js` Test 8 (`401`). |
| NEG-05 | Cross-event photo access (`Event A` → `Event B`) | **PASS** | `security_remediation_regression.test.js` Tests 4–6 (`403`). |
| NEG-06 | Intra-event unmatched thumbnail access (`Event A` → unmatched `Event A`) | **FAIL** | `mediaController.js:15–20` uses `requireMatch: false` (confirmed by source inspection). |
| NEG-07 | Unauthenticated media access / direct `/uploads/` | **PASS** | `e2e_full_v1_launch.test.js` Step 13 (`401` and `403`). |
| NEG-08 | Invalid image upload (spoofed magic bytes) | **PASS (Chunked)** / **FAIL (Selfie)** | Tested for chunked upload in `phase3_ingestion.test.js`; **missing** on `uploadSelfie` and legacy `uploadPhotos`. |
| NEG-09 | Missing biometric consent | **PASS (Backend)** | `security_remediation_regression.test.js` Test 8 (`400`). |
| NEG-10 | Concurrent single-use invite redemption | **PASS** | `security_remediation_regression.test.js` Test 10 (1×`200`, 4×`409`). |
| NEG-11 | Symlink / path traversal in `storageService.getFilePath` | **PASS (Unit)** / **FAIL (Controller)** | Direct `storageService.getFilePath` rejects traversal & junctions (`Test 9`), **but** `mediaController`/`downloadController` **bypass `getFilePath()` entirely**! |
| NEG-12 | `envValidator` in production with missing secrets | **FAIL** | Live reproduction confirmed `process.argv` containing `'test'` bypasses validation completely. |
| NEG-13 | Logout followed by media access | **NOT TESTED** | `phase2_integration.test.js` Scenario 15 checks cookie clearing only; does not re-hit media route. |
| NEG-14 | Multiple faces in a selfie / no match | **UNIT ONLY** | Implemented in `faceService.extractSingleFace`, **not tested against real multi-face photos**. |
| NEG-15 | Database down / AI model load failure | **FAIL (Code)** | `/api/health/ready` returns 503 on DB down (good), **but** `faceService.loadModels()` swallows failures and server boots "healthy". |
| NEG-16 | In-process queue restart recovery | **PASS** | `in_process_queue_recovery.test.js` passes. *Minor defect: `phase3_ingestion.test.js` leaves retry timers running past DB disconnect.* |
| NEG-17 | Backend unavailable during frontend load | **PARTIAL** | `/invite/DEMO-CODE` handles cleanly; `/admin` **flashes full dashboard** before auth check fails; `/dashboard` shows selfie screen to logged-out users. |
| NEG-18 | `auth_security.test.js` / `upload_validation.test.js` fidelity | **LOW FIDELITY** | Both tests **copy-paste** logic into test files instead of importing production modules! |

---

## 4. Test Suite Count Reconciliation
- **16 test files**, **97 discrete test scenarios**, **5 top-level suite containers** (`database_backed_processing`, `e2e_full_v1_launch`, `face_recognition_calibration`, `invitation_pin_auth`, `security_remediation_regression`).
- **Node.js Runner Total:** `97 + 5 = 102` tests — **102 pass, 0 fail, 0 skipped** (`208.22s`).
