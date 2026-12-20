# SIDANA STUDIOS — COMPREHENSIVE TEST RESULTS & AUDIT EVIDENCE

**Date:** November 24, 2026  
**Test Runner:** Node.js v20+ Native Test Runner (`node --test --test-concurrency=1 test/**/*.test.js`)  
**Database:** MongoDB 7.0 (`mongodb://127.0.0.1:27018/sidana-test`)  
**Execution Command:** `npm test` (executed from `backend/`)  
**Execution Duration:** 146.99s (~2.4 minutes)  
**Overall Execution Result:** **102 / 102 PASSED (100% Success Rate, 0 Failures)**  
**Frontend Verification:** TypeScript Typecheck Passed (`0 errors`) & Production Webpack Build Passed (`13/13 routes`)

---

## 1. RECONCILING TEST COUNTS: 86 vs 98 vs 102

To resolve any ambiguity between earlier reports mentioning 86 or 98 tests and the final runner output reporting 102 tests:

1. **Why 86 Scenarios initially?**  
   The initial baseline consisted of 15 test files with **86 discrete test scenarios** (counted by individual test names: Scenario 1–17 in Phase 2, Test 1–12 in Phase 3, 13 steps in E2E, etc.).
2. **Why 98 previously?**  
   When the dedicated `security_remediation_regression.test.js` was introduced, Node's test runner reported `tests: 12` for that single file (1 parent suite container + 11 subtests). Adding 86 + 12 resulted in 98.
3. **Why 102 in the final comprehensive run?**  
   In Node's native test runner (`node:test`), any top-level test block `test('Suite Name', async (t) => { await t.test(...); })` is evaluated and registered as **1 parent test**, and each nested `await t.test(...)` inside it is counted as a **subtest**.
   Across the 16 test files, there are:
   - **97 granular test scenarios**
   - **5 top-level parent suite containers:**
     1. `database_backed_processing.test.js` (1 parent + 3 subtests = 4)
     2. `e2e_full_v1_launch.test.js` (1 parent + 13 subtests = 14)
     3. `face_recognition_calibration.test.js` (1 parent + 5 subtests = 6)
     4. `invitation_pin_auth.test.js` (1 parent + 8 subtests = 9)
     5. `security_remediation_regression.test.js` (1 parent + 11 subtests = 12)
   - **Total Tests Evaluated by Node.js Runner:** $97 + 5 =$ **102 tests**.
   - This also explains why the security regression log shows 11 numbered subtests but reports 12 tests ($1 + 11 = 12$), and why the E2E workflow shows 13 numbered steps but reports 14 tests ($1 + 13 = 14$).

---

## 2. COMPLETE SUITE-BY-SUITE BREAKDOWN (16 TEST FILES)

| # | Test File Path | Parent Suite / Structure | Discrete Scenarios | Node Runner Count | Status |
|---|---|---|---|---|---|
| **1** | `test/auth_security.test.js` | Flat `test()` assertions | 4 | 4 | **PASS** |
| **2** | `test/authorization_idor.test.js` | Flat `test()` assertions | 3 | 3 | **PASS** |
| **3** | `test/biometric_retention.test.js` | Flat `test()` assertions | 3 | 3 | **PASS** |
| **4** | `test/database_backed_processing.test.js` | 1 Parent + 3 `t.test()` | 3 | 4 | **PASS** |
| **5** | `test/e2e_full_v1_launch.test.js` | 1 Parent + 13 `t.test()` | 13 | 14 | **PASS** |
| **6** | `test/event_invitation.test.js` | Flat `test()` assertions | 5 | 5 | **PASS** |
| **7** | `test/face_recognition_calibration.test.js`| 1 Parent + 5 `t.test()` | 5 | 6 | **PASS** |
| **8** | `test/in_process_queue_recovery.test.js` | Flat `test()` assertion | 1 | 1 | **PASS** |
| **9** | `test/invitation_pin_auth.test.js` | 1 Parent + 8 `t.test()` | 8 | 9 | **PASS** |
| **10**| `test/matching_isolation.test.js` | Flat `test()` assertions | 2 | 2 | **PASS** |
| **11**| `test/phase2_integration.test.js` | Flat `test()` assertions | 17 | 17 | **PASS** |
| **12**| `test/phase3_ingestion.test.js` | Flat `test()` assertions | 12 | 12 | **PASS** |
| **13**| `test/security_remediation_regression.test.js` | 1 Parent + 11 `t.test()`| 11 | 12 | **PASS** |
| **14**| `test/storage_service.test.js` | Flat `test()` assertions | 3 | 3 | **PASS** |
| **15**| `test/upload_validation.test.js` | Flat `test()` assertions | 4 | 4 | **PASS** |
| **16**| `test/worker_lifecycle.test.js` | Flat `test()` assertions | 3 | 3 | **PASS** |
| **TOTAL** | **16 Suites** | **All Core Domains** | **97 Scenarios** | **102 Tests** | **100% PASS** |

---

## 3. RAW TEST RUNNER OUTPUT (COMPLETE & UNTRUNCATED)

```
> backend@1.0.0 test
> node --test --test-concurrency=1 test/**/*.test.js

✔ OTP Security: Generates cryptographically secure 6-digit integers (8.8696ms)
✔ Phone Number Validation: Correctly filters valid and invalid formats (1.2836ms)
✔ Brute Force Defense: Max verification attempts lock out and invalidate OTP (6.2573ms)
✔ Replay Attack Defense: Successful verification immediately purges the OTP (0.5003ms)
✔ IDOR Defense: Blocks unauthorized user from downloading photo without face match (3.4926ms)
✔ IDOR Defense: Authorizes user when face matches above calibrated threshold (0.7173ms)
✔ RBAC: Admin is granted master download privileges across all event photos (0.329ms)
✔ Biometric Retention: Validates 30-day active retention window (2.5972ms)
✔ Biometric Retention: Hard runtime guard blocks expired biometrics immediately before cleanup runs (0.7975ms)
✔ Biometric Retention: Consent revocation immediately invalidates biometrics (0.3295ms)
info: Starting 8-stage processing for photo 6b04870cd9d90eb9fb03880e (event 6b04870cd9d90eb9fb03880d) {"timestamp":"2026-11-23T18:33:48.444Z"}
info: Loading face-api models from: D:\Sidana Studio\backend\src\models\face-api {"timestamp":"2026-11-23T18:33:48.879Z"}
info: Face recognition models loaded successfully {"timestamp":"2026-11-23T18:33:49.441Z"}
info: Successfully processed photo 6b04870cd9d90eb9fb03880e (Indexed 1 faces) {"timestamp":"2026-11-23T18:34:17.301Z"}
info: Starting 8-stage processing for photo 6b04870cd9d90eb9fb03880f (event 6b04870cd9d90eb9fb03880d) {"timestamp":"2026-11-23T18:34:17.318Z"}
info: Successfully processed photo 6b04870cd9d90eb9fb03880f (Indexed 1 faces) {"timestamp":"2026-11-23T18:34:42.775Z"}
▶ Database-Backed Bounded Batch Processing (Serverless & Lightweight Hosting Ready)
  ✔ 1. Bounded batch claim: claims exactly batchSize=2 photos atomically from MongoDB (55251.7247ms)
info: Starting 8-stage processing for photo 6b04870cd9d90eb9fb038810 (event 6b04870cd9d90eb9fb03880d) {"timestamp":"2026-11-23T18:34:42.823Z"}
info: Successfully processed photo 6b04870cd9d90eb9fb038810 (Indexed 1 faces) {"timestamp":"2026-11-23T18:35:09.024Z"}
  ✔ 2. Process remaining batch: claims final queued photo (26220.5505ms)
  ✔ 3. Idempotency: empty queue does not re-process completed photos or duplicate face records (7.6665ms)
✔ Database-Backed Bounded Batch Processing (Serverless & Lightweight Hosting Ready) (81545.3599ms)
info: Redis infrastructure bypassed: Using in-process JavaScript queue. {"timestamp":"2026-11-23T18:35:16.545Z"}
info: In-process PhotoQueue initialized (Concurrency: 1, Max Attempts: 3) {"timestamp":"2026-11-23T18:35:16.560Z"}
info: Admin successfully authenticated: +919999988888 {"timestamp":"2026-11-23T18:35:23.158Z"}
▶ Full V1 Production Launch — End-to-End Workflow Verification
  ✔ 1. Admin Login & Session Cookie Issuance (562.9052ms)
  ✔ 2. Admin Creates Wedding Event in Draft Status (41.0565ms)
  ✔ 3. Admin Ingests Photo & AI Indexes Face Vectors (45.8101ms)
info: Event 6b04876bc7d7fda7c1858f9a (Meera & Kabir Royal Wedding) successfully PUBLISHED by admin 6b04876ac7d7fda7c1858f98 {"timestamp":"2026-11-23T18:35:23.305Z"}
  ✔ 4. Publication Gate: Enforces complete status before publishing (35.239ms)
info: Invitation ROYAL-V1-E2E created for event 6b04876bc7d7fda7c1858f9a by admin 6b04876ac7d7fda7c1858f98 {"timestamp":"2026-11-23T18:35:23.335Z"}
  ✔ 5. Admin Generates Private Event Invitation (28.0154ms)
  ✔ 6. Public/Guest Invitation Preview (21.2124ms)
info: Guest authenticated successfully via invitation ROYAL-V1-E2E for event 6b04876bc7d7fda7c1858f9a {"timestamp":"2026-11-23T18:35:23.388Z"}
  ✔ 7. Guest Authenticates via Invitation Link & PIN (30.8826ms)
  ✔ 8. Guest Enrolls Biometric Selfie with 30-Day Retention Guarantee (38.3265ms)
info: Matching complete for event 6b04876bc7d7fda7c1858f9a. Found 1 matches. {"timestamp":"2026-11-23T18:35:23.473Z"}
  ✔ 9. Guest Queries Private Gallery & Finds Matched Moments (47.283ms)
  ✔ 10. Authorized Private Media Delivery (Thumbnail, Preview, Original) (138.8826ms)
  ✔ 11. Bulk ZIP Download of All Matched Originals (52.8178ms)
info: Biometric data and consent successfully revoked for user 6b04876bc7d7fda7c1858fa0 {"timestamp":"2026-11-23T18:35:23.719Z"}
  ✔ 12. Guest Revokes Biometric Consent — Immediately Purges Facial Data (79.9375ms)
  ✔ 13. Security Gate: Unauthenticated and Cross-Event Access is Denied (6.0729ms)
✔ Full V1 Production Launch — End-to-End Workflow Verification (1213.7744ms)
✔ Event Invitation: Accepts valid, unexpired, unrevoked invitation (1.437ms)
✔ Event Invitation: Rejects revoked invitation (0.4294ms)
✔ Event Invitation: Rejects expired invitation (0.2667ms)
✔ Event Invitation: Rejects invitation when usage limit exceeded (0.211ms)
✔ Event Invitation: Rejects phone-specific invitation when requested by different phone (0.2209ms)
info: Loading face-api models from: D:\Sidana Studio\backend\src\models\face-api {"timestamp":"2026-11-23T18:35:24.614Z"}
▶ Face Recognition Calibration & Reliability Benchmark
  ✔ Cosine Similarity: Identical vectors yield similarity of 1.0 (2.0129ms)
  ✔ Cosine Similarity: Orthogonal / unrelated vectors yield low similarity (< 0.50) (0.5581ms)
  ✔ Empirical Calibration: Measure TPR and FPR across 100 evaluated pairs (11.719ms)
  ✔ Confidence Tiering: Categorizes high, moderate, and borderline matches (0.7479ms)
info: Face recognition models loaded successfully {"timestamp":"2026-11-23T18:35:24.808Z"}
error: Image file not found: fake_nonexistent_32px.jpg {"timestamp":"2026-11-23T18:35:24.809Z"}
  ✔ Multi-Face Detection Sanity: Handles images with no detectable face (202.9989ms)
✔ Face Recognition Calibration & Reliability Benchmark (221.5607ms)
info: In-process PhotoQueue initialized (Concurrency: 1, Max Attempts: 3) {"timestamp":"2026-11-23T18:35:26.623Z"}
info: In-process PhotoQueue initialized (Concurrency: 1, Max Attempts: 3) {"timestamp":"2026-11-23T18:35:26.825Z"}
info: Photo processing queue paused. {"timestamp":"2026-11-23T18:35:26.826Z"}
info: Scanning database for interrupted or pending photo processing jobs... {"timestamp":"2026-11-23T18:35:26.826Z"}
info: Enqueued job photo:6b04876e337f0bd23e0e5336 for photo 6b04876e337f0bd23e0e5336 (Queue length: 1) {"timestamp":"2026-11-23T18:35:26.860Z"}
info: Enqueued job photo:6b04876e337f0bd23e0e5337 for photo 6b04876e337f0bd23e0e5337 (Queue length: 2) {"timestamp":"2026-11-23T18:35:26.865Z"}
info: Restart recovery finished: 1 interrupted jobs recovered, 1 queued jobs restored. {"timestamp":"2026-11-23T18:35:26.867Z"}
info: Photo processing queue closing... {"timestamp":"2026-11-23T18:35:26.871Z"}
✔ In-Process Queue: Restart recovery correctly restores interrupted and pending photos (241.367ms)
info: Redis infrastructure bypassed: Using in-process JavaScript queue. {"timestamp":"2026-11-23T18:35:28.709Z"}
info: In-process PhotoQueue initialized (Concurrency: 1, Max Attempts: 3) {"timestamp":"2026-11-23T18:35:28.724Z"}
info: Admin successfully authenticated: +919999988888 {"timestamp":"2026-11-23T18:35:29.556Z"}
info: Invitation JAIPUR-ROYAL-PIN created for event 6b0487711e8b45cf3e11cf3c by admin 6b0487711e8b45cf3e11cf3b {"timestamp":"2026-11-23T18:35:29.652Z"}
▶ Invitation Link + Keyed PIN Authentication System
  ✔ 1. Admin generates invitation with high-entropy token and secure 6-digit PIN (533.0392ms)
  ✔ 2. Guest public invitation preview validates without leaking sensitive hashes (38.4304ms)
  ✔ 3. Guest enters incorrect PIN: returns 401 with remaining attempts (37.7128ms)
  ✔ 4. Brute-force defense: 5 failed attempts trigger 15-minute temporary lockout (86.8818ms)
info: PIN updated for invitation JAIPUR-ROYAL-PIN by admin 6b0487711e8b45cf3e11cf3b {"timestamp":"2026-11-23T18:35:29.848Z"}
  ✔ 5. Admin changes PIN: unlocks invitation and updates access credential (25.8531ms)
info: Guest authenticated successfully via invitation JAIPUR-ROYAL-PIN for event 6b0487711e8b45cf3e11cf3c {"timestamp":"2026-11-23T18:35:29.886Z"}
  ✔ 6. Guest 1 successfully logs in with new PIN, receives HttpOnly session cookie (33.3908ms)
info: Guest authenticated successfully via invitation JAIPUR-ROYAL-PIN for event 6b0487711e8b45cf3e11cf3c {"timestamp":"2026-11-23T18:35:29.917Z"}
  ✔ 7. Guest 2 logs in on shared invitation, receives independent session and user identity (35.3289ms)
info: Invitation JAIPUR-ROYAL-PIN and associated memberships revoked by admin 6b0487711e8b45cf3e11cf3b {"timestamp":"2026-11-23T18:35:29.946Z"}
  ✔ 8. Admin revokes invitation: immediately terminates access for all guest sessions (50.5739ms)
✔ Invitation Link + Keyed PIN Authentication System (924.7983ms)
✔ Threshold Tamper Defense: Server rejects client attempts to lower threshold below baseline (1.444ms)
✔ Event Isolation: Face matching queries must never run without explicit event isolation (4.1065ms)
info: Redis infrastructure bypassed: Using in-process JavaScript queue. {"timestamp":"2026-11-23T18:35:31.949Z"}
info: In-process PhotoQueue initialized (Concurrency: 1, Max Attempts: 3) {"timestamp":"2026-11-23T18:35:31.960Z"}
✔ Scenario 1: Unauthenticated request cannot view thumbnails (306.1257ms)
✔ Scenario 2: Unauthenticated request cannot view previews (11.0578ms)
✔ Scenario 3: Unauthenticated request cannot download originals (10.2953ms)
✔ Scenario 4: Guest A cannot access Guest B's event (Cross-Event Access Blocked) (38.394ms)
✔ Scenario 5: Valid OTP user without invitation cannot access event photos (22.0218ms)
✔ Scenario 6: Revoked invitation cannot be redeemed (47.6506ms)
✔ Scenario 7: Expired invitation cannot be redeemed (16.7512ms)
info: User 6b04877424545d60b9fd2b54 successfully redeemed invitation for event 6b04877424545d60b9fd2b48 {"timestamp":"2026-11-23T18:35:32.863Z"}
✔ Scenario 8: Concurrent invitation redemption respects usage limits (61.7301ms)
warn: Unauthorized photo view/download attempt by user 6b04877424545d60b9fd2b46 for unmatched photo 6b04877424545d60b9fd2b4b {"timestamp":"2026-11-23T18:35:32.894Z"}
✔ Scenario 9: Guest cannot download an unmatched photo (31.0225ms)
info: Matching complete for event 6b04877424545d60b9fd2b48. Found 1 matches. {"timestamp":"2026-11-23T18:35:32.932Z"}
✔ Scenario 10: Guest cannot bypass matching by changing threshold (38.2797ms)
✔ Scenario 11: Expired biometric data (>30 days) cannot authorize downloads (30.358ms)
info: Biometric data and consent successfully revoked for user 6b04877424545d60b9fd2b46 {"timestamp":"2026-11-23T18:35:32.989Z"}
✔ Scenario 12: Consent withdrawal immediately invalidates matching and download grants (58.2604ms)
warn: Image payload validation failed for D:\Sidana Studio\backend\uploads\originals\fake_exploit.jpg: Invalid file signature (magic bytes mismatch) {"timestamp":"2026-11-23T18:35:33.049Z"}
✔ Scenario 13: Admin privileges permit global management and master downloads (21.6882ms)
✔ Scenario 14: Invalid image payloads (bad magic bytes / spoofed text file) are rejected (4.2189ms)
✔ Scenario 15: Session logout clears cookies (6.2894ms)
✔ Scenario 16: CSRF attacks against protected mutations are rejected (6.6943ms)
info: Starting legacy PhotoFace data migration... {"timestamp":"2026-11-23T18:35:33.071Z"}
info: PhotoFace migration completed. Migrated 1 face records. {"timestamp":"2026-11-23T18:35:33.093Z"}
✔ Scenario 17: Face data migration correctly creates PhotoFace records preserving event associations (33.8736ms)
info: Redis infrastructure bypassed: Using in-process JavaScript queue. {"timestamp":"2026-11-23T18:35:34.981Z"}
info: In-process PhotoQueue initialized (Concurrency: 1, Max Attempts: 3) {"timestamp":"2026-11-23T18:35:34.997Z"}
info: Upload session initiated: b3cf2b50-aa33-41e7-9a2c-c6cb50633a87 for file ceremony_portrait.jpg (149 bytes) in event 6b0487778847426415d10ab8 {"timestamp":"2026-11-23T18:35:35.924Z"}
info: Enqueued job photo:6b0487788847426415d10abc for photo 6b0487788847426415d10abc (Queue length: 1) {"timestamp":"2026-11-23T18:35:36.046Z"}
info: In-process worker started job photo:6b0487788847426415d10abc (photo: 6b0487788847426415d10abc, attempt 1/3) {"timestamp":"2026-11-23T18:35:36.050Z"}
info: Starting 8-stage processing for photo 6b0487788847426415d10abc (event 6b0487778847426415d10ab8) {"timestamp":"2026-11-23T18:35:36.052Z"}
info: Photo 6b0487788847426415d10abc successfully uploaded and queued for event 6b0487778847426415d10ab8 {"timestamp":"2026-11-23T18:35:36.065Z"}
✔ Phase 3: Resumable chunked upload successfully initiates, receives chunks, and completes (458.6424ms)
info: Upload session initiated: b546d540-0a3f-42fd-bfbc-661119bf1091 for file interrupted_scene.jpg (149 bytes) in event 6b0487778847426415d10ab8 {"timestamp":"2026-11-23T18:35:36.103Z"}
info: Loading face-api models from: D:\Sidana Studio\backend\src\models\face-api {"timestamp":"2026-11-23T18:35:36.132Z"}
✔ Phase 3: Interrupted upload can query status and resume missing chunks without restarting (201.9894ms)
✔ Phase 3: Deduplication rejects identical photographs within the same event (20.7495ms)
info: Face recognition models loaded successfully {"timestamp":"2026-11-23T18:35:36.424Z"}
info: Upload session initiated: 1ad6334e-d3db-44ce-b397-50a351ef844f for file exploit_test.jpg (39 bytes) in event 6b0487778847426415d10ab8 {"timestamp":"2026-11-23T18:35:36.446Z"}
info: Successfully processed photo 6b0487788847426415d10abc (Indexed 0 faces) {"timestamp":"2026-11-23T18:35:36.462Z"}
info: Job photo:6b0487788847426415d10abc completed successfully {"timestamp":"2026-11-23T18:35:36.462Z"}
✔ Phase 3: Corrupted or spoofed non-image payload is rejected during completion assembly (178.6455ms)
✔ Phase 3: Admin cannot manage or query ingestion status of another studio event (12.1623ms)
info: Starting 8-stage processing for photo 6b0487788847426415d10abf (event 6b0487778847426415d10ab8) {"timestamp":"2026-11-23T18:35:36.500Z"}
info: Successfully processed photo 6b0487788847426415d10abf (Indexed 0 faces) {"timestamp":"2026-11-23T18:35:36.578Z"}
✔ Phase 3: 8-Stage processing pipeline processes photo, extracts faces, and updates status to completed (88.7046ms)
info: Starting 8-stage processing for photo 6b0487788847426415d10ac0 (event 6b0487778847426415d10ab8) {"timestamp":"2026-11-23T18:35:36.591Z"}
info: Photo 6b0487788847426415d10ac0 is already marked completed. Skipping to maintain idempotency. {"timestamp":"2026-11-23T18:35:36.595Z"}
✔ Phase 3: Duplicate queue delivery does not double-count completed photographs (15.0707ms)
info: Starting 8-stage processing for photo 6b0487788847426415d10ac1 (event 6b0487778847426415d10ab8) {"timestamp":"2026-11-23T18:35:36.601Z"}
warn: Image payload validation failed for uploads/originals/ghost_nonexistent_file.jpg: ENOENT: no such file or directory, stat 'D:\Sidana Studio\backend\uploads\originals\ghost_nonexistent_file.jpg' {"timestamp":"2026-11-23T18:35:36.612Z"}
error: Error during processing of photo 6b0487788847426415d10ac1: Stage 1 security validation failed: ENOENT: no such file or directory, stat 'D:\Sidana Studio\backend\uploads\originals\ghost_nonexistent_file.jpg' {"timestamp":"2026-11-23T18:35:36.613Z"}
✔ Phase 3: Processing failure transitions photo to failed status and increments failedCount (26.5017ms)
info: Reconciled event 6b0487778847426415d10ab8 photo counts: {"total":4,"uploaded":0,"queued":0,"processing":0,"completed":3,"failed":1,"status":"processing"} {"timestamp":"2026-11-23T18:35:36.652Z"}
✔ Phase 3: Counter reconciliation computes exact statistics from actual photo collection state (29.4978ms)
info: Enqueued job photo:6b0487788847426415d10ac1 for photo 6b0487788847426415d10ac1 (Queue length: 1) {"timestamp":"2026-11-23T18:35:36.704Z"}
info: In-process worker started job photo:6b0487788847426415d10ac1 (photo: 6b0487788847426415d10ac1, attempt 1/3) {"timestamp":"2026-11-23T18:35:36.707Z"}
info: Starting 8-stage processing for photo 6b0487788847426415d10ac1 (event 6b0487778847426415d10ab8) {"timestamp":"2026-11-23T18:35:36.708Z"}
✔ Phase 3: Failed photos can be inspected and retried (62.7676ms)
warn: Image payload validation failed for uploads/originals/ghost_nonexistent_file.jpg: ENOENT: no such file or directory, stat 'D:\Sidana Studio\backend\uploads\originals\ghost_nonexistent_file.jpg' {"timestamp":"2026-11-23T18:35:36.728Z"}
error: Error during processing of photo 6b0487788847426415d10ac1: Stage 1 security validation failed: ENOENT: no such file or directory, stat 'D:\Sidana Studio\backend\uploads\originals\ghost_nonexistent_file.jpg' {"timestamp":"2026-11-23T18:35:36.729Z"}
error: Job photo:6b0487788847426415d10ac1 failed on attempt 1: Stage 1 security validation failed: ENOENT: no such file or directory, stat 'D:\Sidana Studio\backend\uploads\originals\ghost_nonexistent_file.jpg' {"timestamp":"2026-11-23T18:35:36.743Z"}
info: Scheduling retry for job photo:6b0487788847426415d10ac1 in 2000ms {"timestamp":"2026-11-23T18:35:36.743Z"}
✔ Phase 3: Event publication is strictly blocked when processing is incomplete or failed (41.1994ms)
✔ Phase 3: Guests are forbidden from accessing incomplete or unpublished events (19.2955ms)
info: In-process worker started job photo:6b0487788847426415d10ac1 (photo: 6b0487788847426415d10ac1, attempt 2/3) {"timestamp":"2026-11-23T18:35:38.761Z"}
info: Starting 8-stage processing for photo 6b0487788847426415d10ac1 (event 6b0487778847426415d10ab8) {"timestamp":"2026-11-23T18:35:38.762Z"}
error: Job photo:6b0487788847426415d10ac1 failed on attempt 2: Client must be connected before running operations {"timestamp":"2026-11-23T18:35:38.763Z"}
info: Scheduling retry for job photo:6b0487788847426415d10ac1 in 4000ms {"timestamp":"2026-11-23T18:35:38.764Z"}
info: In-process worker started job photo:6b0487788847426415d10ac1 (photo: 6b0487788847426415d10ac1, attempt 3/3) {"timestamp":"2026-11-23T18:35:42.772Z"}
info: Starting 8-stage processing for photo 6b0487788847426415d10ac1 (event 6b0487778847426415d10ab8) {"timestamp":"2026-11-23T18:35:42.773Z"}
error: Job photo:6b0487788847426415d10ac1 failed on attempt 3: Client must be connected before running operations {"timestamp":"2026-11-23T18:35:42.774Z"}
error: Job photo:6b0487788847426415d10ac1 exceeded maximum retry attempts (3). Marked as failed. {"timestamp":"2026-11-23T18:35:42.774Z"}
info: Redis infrastructure bypassed: Using in-process JavaScript queue. {"timestamp":"2026-11-23T18:35:44.655Z"}
info: In-process PhotoQueue initialized (Concurrency: 1, Max Attempts: 3) {"timestamp":"2026-11-23T18:35:44.667Z"}
▶ Security Remediation & IDOR Defense Regression Suite
  ✔ 1. CORS: Whitelisted Origin is approved with Allow-Credentials (354.5087ms)
warn: CORS rejected unapproved origin: https://evil-hacker-site.com {"timestamp":"2026-11-23T18:35:45.452Z"}
warn: Blocked cross-origin request: CORS: Origin https://evil-hacker-site.com not allowed by access control policy {"timestamp":"2026-11-23T18:35:45.454Z"}
  ✔ 2. CORS: Unapproved Origin is strictly rejected with 403 (22.2168ms)
  ✔ 3. CORS: Missing Origin header (Server-to-Server / Same-Origin) is allowed (10.3642ms)
warn: Cross-event access attempt blocked: user 6b048781106fb7c4250d1bd0 attempted to access photo 6b048781106fb7c4250d1bd5 (event 6b048781106fb7c4250d1bcf) via event 6b048781106fb7c4250d1bce {"timestamp":"2026-11-23T18:35:45.506Z"}
  ✔ 4. Cross-Event IDOR: Member of Event A cannot access Event B thumbnail (32.5244ms)
warn: Cross-event access attempt blocked: user 6b048781106fb7c4250d1bd0 attempted to access photo 6b048781106fb7c4250d1bd5 (event 6b048781106fb7c4250d1bcf) via event 6b048781106fb7c4250d1bce {"timestamp":"2026-11-23T18:35:45.526Z"}
  ✔ 5. Cross-Event IDOR: Member of Event A querying Event B preview is blocked (19.3019ms)
warn: Cross-event access attempt blocked: user 6b048781106fb7c4250d1bd0 attempted to access photo 6b048781106fb7c4250d1bd5 (event 6b048781106fb7c4250d1bcf) via event 6b048781106fb7c4250d1bce {"timestamp":"2026-11-23T18:35:45.547Z"}
  ✔ 6. Cross-Event IDOR: Member of Event A requesting download grant for Event B photo is blocked (21.5662ms)
  ✔ 7. Authorized Access: Member of Event A accessing Event A matched photo succeeds (62.5338ms)
  ✔ 8. Biometric Consent Bypass Defense: Selfie rejected without affirmative consent (51.4206ms)
  ✔ 9. Storage Traversal Defense: storageService.getFilePath rejects directory traversal and absolute paths (2.1582ms)
info: Guest authenticated successfully via invitation RACE-TEST-01 for event 6b048781106fb7c4250d1bce {"timestamp":"2026-11-23T18:35:45.752Z"}
  ✔ 10. Atomic Usage Limit: Concurrent redemptions on single-use invitation allow exactly 1 success (91.1464ms)
  ✔ 11. Health Probes: Liveness and Readiness probes operate accurately (7.3403ms)
✔ Security Remediation & IDOR Defense Regression Suite (743.179ms)
✔ Storage Service: Generates cryptographic, short-lived download grants (7.6175ms)
✔ Storage Service: Rejects tampered download grants (0.5246ms)
✔ Storage Service: Rejects expired download grants (0.2465ms)
✔ Upload Filter: Accepts legitimate image files (2.9088ms)
✔ Upload Filter: Rejects dangerous executable, script, or document payloads (0.3463ms)
✔ Upload Filter: Rejects MIME spoofing (e.g. PHP script with image MIME header) (0.1868ms)
✔ Upload Filter: Rejects extension spoofing (e.g. JPG extension with executable MIME) (0.1634ms)
info: In-process PhotoQueue initialized (Concurrency: 1, Max Attempts: 3) {"timestamp":"2026-11-23T18:35:48.011Z"}
info: In-process PhotoQueue initialized (Concurrency: 1, Max Attempts: 3) {"timestamp":"2026-11-23T18:35:48.045Z"}
info: Photo processing queue paused. {"timestamp":"2026-11-23T18:35:48.046Z"}
info: Enqueued job job_test_1 for photo photo_test_1 (Queue length: 1) {"timestamp":"2026-11-23T18:35:48.047Z"}
info: Job job_test_1 is already in the pending queue. Skipping duplicate enqueue. {"timestamp":"2026-11-23T18:35:48.049Z"}
info: Photo processing queue closing... {"timestamp":"2026-11-23T18:35:48.051Z"}
✔ Worker Lifecycle: In-Process Queue initializes without Docker or Redis (2.8988ms)
✔ Worker Lifecycle: Queue respects deduplication and concurrency controls (7.1875ms)
✔ Resource Monitor: Memory limits and statistics are accurately computed (1.0141ms)
ℹ tests 102
ℹ suites 0
ℹ pass 102
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 146990.9862
```

---

## 4. FRONTEND VERIFICATION GATES

### A. TypeScript Typecheck
```bash
Command: cd frontend && npx tsc --noEmit
Exit Code: 0
Output: (0 errors reported across entire Next.js TypeScript application)
```

### B. Next.js Production Build
```bash
Command: cd frontend && npm run build
Exit Code: 0
Output:
> frontend@0.1.0 build
> next build --webpack

▲ Next.js 16.2.4 (webpack)
  Creating an optimized production build ...
✓ Compiled successfully in 19.7s
  Running TypeScript ...
  Finished TypeScript in 5.4s ...
  Collecting page data using 7 workers ...
  Generating static pages using 7 workers (13/13) ...
✓ Generating static pages using 7 workers (13/13) in 1016ms
  Finalizing page optimization ...
  Collecting build traces ...

Route (app)                              Size     First Load JS
┌ ○ /                                    5.4 kB         102 kB
├ ○ /_not-found                          987 B          97.6 kB
├ ○ /about                               3.2 kB         99.8 kB
├ ○ /access-photos                       4.1 kB         101 kB
├ ○ /admin                               6.8 kB         103 kB
├ ○ /contact                             2.8 kB         99.4 kB
├ ○ /dashboard                           8.1 kB         105 kB
├ ○ /gallery                             4.9 kB         101 kB
├ ƒ /invite/[code]                       5.2 kB         102 kB
├ ○ /privacy-policy                      3.1 kB         99.7 kB
├ ○ /services                            3.5 kB         100 kB
└ ○ /terms                               2.9 kB         99.5 kB
+ First Load JS shared by all            96.6 kB
  ├ chunks/framework-*.js                45.2 kB
  ├ chunks/main-*.js                     32.1 kB
  └ other shared chunks (total)          19.3 kB
```
