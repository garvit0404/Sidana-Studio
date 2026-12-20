# Sidana Studios — Functional Test Results

**Date:** December 20, 2026  
**Sources:** Automated Node.js test runner (`backend/test/**/*.test.js`), headless Chromium CDP E2E scripts (`auth_browser_e2e.js`, `verify_hero_and_guest_e2e.js`), and `next start` header verification.

---

## 1. Automated Backend Suite (`npm test`)

- **Command:** `npm test` (with isolated `NODE_ENV=test` and `mongodb://127.0.0.1:27018/sidana-test`)
- **Exit Code:** `0`
- **Totals:** `tests: 120 | pass: 120 | fail: 0 | cancelled: 0 | skipped: 0 | duration: 22.00s`

| Test File | Key Coverage | Result |
|---|---|---|
| `auth_security.test.js` | Real `EventInvitation` token/PIN hashing, no default `pinHash`, timing-safe compare | **PASS** |
| `authorization_idor.test.js` | Unmatched denial, matched approval, admin privilege | **PASS** |
| `biometric_retention.test.js` | 30-day expiry, runtime guard, revocation | **PASS** |
| `database_backed_processing.test.js` | Bounded atomic batch claim (`batchSize=2`), idempotency | **PASS** |
| `e2e_full_v1_launch.test.js` | 13-step full API E2E (admin login -> event -> upload -> publish -> invite -> PIN -> selfie -> match -> media -> ZIP -> revoke -> cross-event block) | **PASS** |
| `event_invitation.test.js` | Valid, revoked, expired, maxUses, phone-bound rules | **PASS** |
| `face_recognition_calibration.test.js` | Synthetic cosine similarity sanity & missing-file rejection | **PASS** |
| `in_process_queue_recovery.test.js` | Restart recovery & retry behavior | **PASS** |
| `invitation_pin_auth.test.js` | Full invitation link + keyed PIN flow & lockout | **PASS** |
| `matching_isolation.test.js` | Strict event-scoped matching boundaries | **PASS** |
| `phase2_integration.test.js` | Auth, revoked/expired invite rejection, concurrent redemption race | **PASS** |
| `phase3_ingestion.test.js` | Resumable upload pipeline & deduplication | **PASS** |
| `post_remediation_security.test.js` | **18 new remediation regression tests** (env, admin role, intra-event IDOR, cross-admin, OTP removal, membership revocation, expired session, unauthorized selfie, archiver v8 ZIP, concurrent `/complete`, traversal, CSRF, contact DB, redaction, cleanup, blank peach 0 faces, `/api/health` gating, SW/headers) | **PASS** |
| `security_remediation_regression.test.js` | CORS, cross-event IDOR, consent bypass, symlink traversal, concurrent 1-use invite, health probes | **PASS** |
| `storage_service.test.js` | Signed download grants, tamper & expiry rejection | **PASS** |
| `upload_validation.test.js` | Real `imageFileFilter` rejecting `.exe`/`.php`/`.svg`/spoofed MIME | **PASS** |
| `worker_lifecycle.test.js` | Queue dedup & VPS `HOSTING_LIMITS` (`2 vCPU / 4096 MiB / 75 GB`) | **PASS** |

---

## 2. Browser End-to-End Verification (Headless Chromium CDP)

| Scenario | Evidence | Result |
|---|---|---|
| Unauthenticated `/admin` shows sign-in card with zero dashboard flash | `adminShowsSignInFirst: true` | **PASS** |
| Admin logs in via HttpOnly cookie + navigates cleanly to Ingestion Command | `adminLoggedIn: true`, `admin_authenticated__laptop.png` | **PASS** |
| Admin session persists across reload via HttpOnly cookie | Reload stayed authenticated until Sign Out | **PASS** |
| Admin signs out cleanly back to sign-in view | `adminSignedOut: true` | **PASS** |
| Unauthenticated `/dashboard` redirects to `/access-photos` | `unauthDashboardRedirectPath: "/access-photos"` | **PASS** |
| Guest opens valid `?token=` invite link -> event preview renders | `invitePreviewLoaded: true`, `invite_page__laptop.png` | **PASS** |
| Guest enters real PIN -> lands on `/dashboard` | `onDashboard: true` | **PASS** |
| Explicit biometric consent checkbox defaults unchecked & disables submit | `consentCheck: { exists: true, checked: false, submitDisabled: true }` | **PASS** |
| Guest clicks Log Out -> returns to `/` | `loggedOutHome: true` | **PASS** |
| Homepage hero images all load cleanly in production build | All 4 `complete: true`, `home_loaded__laptop.png` | **PASS** |
| `/about#faqs` anchor exists | `aboutFaqAnchorExists: true` | **PASS** |
| `/privacy-policy` throws zero exceptions | `privacyPolicyExceptions: 0` | **PASS** |
| Browser console errors across all flows | `consoleErrors: []` | **PASS** |

---

## 3. Blocked / Not Tested Scenarios

| Scenario | Reason | Status |
|---|---|---|
| Real wedding photo face recognition accuracy (TPR/FPR) | Consented real wedding photo dataset not provided | **BLOCKED** |
| Live mobile camera selfie capture & permission prompt | Requires physical iOS/Android device over HTTPS | **NOT TESTED** |
| 3,000–4,000 photo upload & indexing stress test on VPS | DreamHost Ubuntu 24.04 VPS not provisioned yet | **BLOCKED** |
| Nginx TLS / Let's Encrypt / PM2 reboot recovery | Deployment deferred per instructions | **NOT TESTED** |
