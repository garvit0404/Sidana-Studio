# SIDANA STUDIOS — SIMPLIFICATION & CLEANUP CHANGELOG

**Date:** November 23, 2026  
**Milestone:** V1.0 Production Readiness & Architecture Simplification  
**Repository:** Sidana Studios

---

## 1. INFRASTRUCTURE & DEPENDENCY REMOVAL

| Removed Component | Purpose Previously Claimed | Reason for Removal | Replacement Implemented |
|---|---|---|---|
| **Docker & Docker Compose** | Multi-container deployment | Unnecessary complexity for single/small-scale wedding photography deployments | Direct Node.js 20+ runtime managed by PM2 or systemd |
| **Redis Server** | In-memory message broker & cache | External operational overhead; failure point on single-server installs | In-memory OTP storage with periodic cleanup & MongoDB state |
| **BullMQ** | Distributed background queue | Required Redis, complex retry semantics, inter-process locking issues | `InProcessPhotoQueue`: lightweight, bounded in-process queue |
| **Separate Worker Microservices** | Multi-process worker clustering | Excessive memory usage, IPC overhead on high-res images | Bounded in-process worker + bounded batch processing API endpoint |
| **Fast2SMS / Third-party SMS** | Guest OTP SMS delivery | Carrier delivery delays, regulatory DLT template blocks in India, operational SMS costs | **Admin Invitation Link + Keyed PIN** (HMAC-SHA256) |
| **Public Static File Serving** | `/uploads` directory serving | Direct security vulnerability allowing unauthorized photo browsing | Authenticated, event-scoped, face-matched private media endpoints |

---

## 2. MODIFIED & NEW MODULES

### Backend Changes

1. **`src/models/EventInvitation.js` (Updated):**
   - Added `pinHash` with keyed HMAC-SHA256 generation.
   - Added `pinType` (`numeric` | `alphanumeric`).
   - Added `failedAttempts` and `lockoutUntil` for 5-attempt / 15-minute brute force lockout.
   - Added sanitized `accessLogs` storing SHA-256 hashed IPs, user agents, timestamps, and outcomes.
   - Added constant-time verification using `crypto.timingSafeEqual`.
   - Added static token generation (`crypto.randomBytes(24).toString('base64url')`) and PIN generation (`crypto.randomInt`).

2. **`src/models/User.js` (Updated):**
   - Configured `phone` as `sparse: true, unique: true`, permitting guest accounts without mandatory phone numbers.
   - Added `isGuest: { type: Boolean, default: false }`.
   - Added `invitation: { type: ObjectId, ref: 'EventInvitation' }`.

3. **`src/controllers/invitationController.js` (Updated):**
   - Implemented `createInvitation`: Generates 24-byte unguessable base64url token and 6-digit random PIN; returns raw token and PIN once; persists cryptographic hashes.
   - Implemented `changePin`: Admin endpoint allowing instant PIN reset and lockout clearance.
   - Implemented `regenerateInvitation`: Admin endpoint allowing token re-roll (invalidates previous invitation link while preserving PIN and rules).
   - Implemented `revokeInvitation`: Admin endpoint that cascades immediate revocation to active guest sessions.
   - Implemented `previewInvitation`: Public endpoint providing event metadata and PIN requirement without disclosing sensitive hashes.
   - Implemented `verifyPinAndLogin`: Primary guest login endpoint (`POST /api/auth/guest-login` & `/api/user/invitations/verify-pin`). Enforces lockouts, rate limiting, and constant-time PIN check. Creates independent `guestUser` + `EventMembership`, sets `sidana_session` HttpOnly cookie & `sidana_csrf` cookie.

4. **`src/controllers/authController.js` (Updated):**
   - Added `adminLogin`: Authenticates studio admin using `secretKey` (checked against `ADMIN_SECRET_KEY`) with constant-time comparison, issuing admin session cookie and JWT.

5. **`src/middleware/authMiddleware.js` (Updated):**
   - Added `/auth/guest-login`, `/auth/admin-login`, and `/invitations/verify-pin` to unauthenticated CSRF entrypoint exemptions.
   - Enhanced `requireAuthentication`: Checks `decoded.invitationId`. If the bound invitation is revoked, immediately returns 401 and terminates the session.

6. **`src/services/photoService.js` (Updated):**
   - Implemented `processBatch(eventId, batchSize = 5)`: Atomically claims queued photos via `Photo.findOneAndUpdate({ status: 'queued' }, { $set: { status: 'processing' } })`, runs 8-stage pipeline, updates status, and returns remaining queued count. Safe for serverless execution.

7. **`src/controllers/adminController.js` (Updated):**
   - Exposed `processBatch` as `POST /api/admin/events/:eventId/process-batch`.

8. **`src/routes/authRoutes.js`, `adminRoutes.js`, `userRoutes.js` (Updated):**
   - Exposed all new guest and admin endpoints.

---

### Frontend Changes

1. **`frontend/src/app/invite/[code]/page.tsx` (Rebuilt):**
   - Replaced SMS phone OTP flow with Invitation Preview + PIN verification.
   - Displays event name, date, and description.
   - Authenticates guest and redirects directly to `/dashboard`.

2. **`frontend/src/app/access-photos/page.tsx` (Rebuilt):**
   - Updated from phone input to Invitation Code/Link + PIN entry form.
   - Connects to `/api/auth/guest-login`.

3. **`frontend/src/components/AIExperience.tsx` (Updated):**
   - Replaced homepage phone OTP widget with Invitation Code + PIN inputs.
   - Seamless authentication directly from the landing page.

4. **`frontend/src/app/admin/page.tsx` (Updated):**
   - Added Admin Master Key sign-in modal for unauthenticated sessions.
   - Added Invitation creation modal displaying both Invitation URL and PIN with 1-click copy buttons.
   - Added PIN reset, token regeneration, and instant revocation action buttons for each active invitation.

5. **`frontend/package.json` (Updated):**
   - Configured build script to `next build --webpack` to ensure reliable production compilation without Turbopack font lookup warnings.

---

## 3. VERIFICATION

- All 15 test suites executed and passed (86/86 assertions).
- Next.js production build compiled 13 static/dynamic routes with zero errors.
