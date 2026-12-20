# Sidana Studios — Pre-Production & Production Promotion Checklist

**Date:** December 20, 2026  
**Target VPS:** DreamHost Ubuntu 24.04 LTS (2 vCPU, 4 GB RAM, 75 GB NVMe SSD) + MongoDB Atlas + Nginx + PM2 + HTTPS

---

## Phase 1: Mandatory Staging Prerequisites (All P0s Cleared)

- [ ] Upgrade `next` past `16.4.4`, set `dangerouslyAllowSVG: false`, remove `image/avif` until patched.
- [ ] Resolve critical/high `npm audit --omit=dev` CVEs in both `backend/` (`mongoose`, `mongodb`, `proxy-addr`, `sharp`, `multer`) and `frontend/` (`next`, `axios`, remove unused `zod`).
- [ ] Remove `process.argv` `'test'` bypass and hardcoded secrets from `envValidator.js`.
- [ ] Fix `adminLogin` so arbitrary `phone` cannot elevate users to `admin`.
- [ ] Enforce `requireMatch: true` on `mediaController.getThumbnail` for guests.
- [ ] Route `mediaController` & `downloadController` through `storageService.getFilePath()`.
- [ ] Exclude `/invite/`, `/dashboard`, `/admin`, `/access-photos` from `public/sw.js` caching.
- [ ] Require high-entropy `token` on invitation preview/login; remove code-only bypass.
- [ ] Fix `redeemInvitation` (require PIN + lockout + never reactivate revoked memberships).
- [ ] Add `guestLoginLimiter` (or remove duplicate `/api/user/invitations/verify-pin`).
- [ ] Add explicit unchecked biometric consent checkbox in `dashboard/page.tsx`.
- [ ] Fix all 7 ESLint errors (`npm run lint` exits `0`).
- [ ] Fix `admin/page.tsx` auth flash (`useState(false)`), upload queue resume/concurrency, and stop 401 polling when logged out.
- [ ] Fix `PWAProvider` dismiss button & `CustomCursor` touch suppression.
- [ ] Add `app.set('trust proxy', 1)`, lower JSON body limit to `2mb`, gate `/api/health` details.
- [ ] Remove legacy OTP routes & hardcoded OTP `'123456'`; stop returning JWTs in JSON bodies.
- [ ] Enforce `studioAdmin` ownership checks on all admin endpoints.
- [ ] Fix `uploadSelfie` (membership check, magic-byte validation, save to `FACES_PATH`).
- [ ] Fix `downloadBulk` (`store: true` / `zlib: 0`, error handling, concurrency cap).
- [ ] Update `nginx/nginx.conf` to `127.0.0.1:5000` / `127.0.0.1:3000`, `proxy_request_buffering off;`, CSP, HSTS, `/_next/static/`.
- [ ] Schedule `runBiometricCleanup()` (daily) and `cleanupAbandonedUploads()` (hourly).
- [ ] Add `SIGTERM`/`SIGINT` graceful shutdown hooks & bind backend to `127.0.0.1`.

---

## Phase 2: Ubuntu 24.04 VPS & MongoDB Atlas Setup

- [ ] Provision **separate MongoDB Atlas databases** and users for staging vs. production (least privilege, IP allowlist to VPS IP only, TLS enabled).
- [ ] Provision **separate private storage directories** (`chmod 700`, owned by non-root app user) outside Nginx web root.
- [ ] Configure **4 GB swapfile** on NVMe SSD to prevent OOM during Next.js builds or TF.js peaks.
- [ ] Install Ubuntu 24.04 system libraries for `canvas` & `sharp` (`build-essential`, `libcairo2-dev`, `libpango1.0-dev`, `libjpeg-dev`, `libgif-dev`, `librsvg2-dev`, `pkg-config`, `python3`).
- [ ] Confirm `npm ci` compiles `canvas` cleanly on the chosen VPS Node.js LTS version (`20.x` or `22.x`).
- [ ] Generate **unique 64-byte random secrets** per environment (do NOT reuse local `.env` values!).
- [ ] Configure firewall (`ufw`): allow ONLY `22`, `80`, `443`. Block external access to `3000`, `5000`, `27017`.
- [ ] Configure Let's Encrypt TLS certificates + auto-renewal (`certbot`).
- [ ] Configure PM2 (`pm2 startup systemd` + `pm2 save`), `instances: 1`, log rotation (`pm2-logrotate`), and `max_memory_restart`.
- [ ] Build frontend off-VPS or with swap enabled: `npm ci` → `npm run build` → optional `npm prune --omit=dev`.
- [ ] Set up automated daily `mongodump` (or Atlas backups) + encrypted offsite photo backups (document 7–14 day backup retention window in `/privacy-policy`).

---

## Phase 3: Production Promotion Gates

- [ ] **Real-Photo AI Calibration:** Benchmark `faceService` with **real consented wedding photos** (group shots, low light, side profiles, turbans, non-face backgrounds) — verify zero false positives on blank frames and acceptable TPR/FAR at chosen `MATCH_THRESHOLD`.
- [ ] **VPS Load Test:** Run 100-photo real-DSLR test on the actual DreamHost VPS measuring avg sec/photo, peak RSS, CPU%, HTTP latency while indexing, and disk usage per photo.
- [ ] **Physical Device QA:** Test iOS Safari & Android Chrome (camera capture, PIN keyboard, `100dvh`, touch targets, PWA install/dismiss, downloads).
- [ ] **Full Negative Security Smoke Test on Staging:** Cross-event IDOR, intra-event unmatched thumbnail IDOR, logout + media fetch, revoked invite + media fetch, expired invite + media fetch, consent withdrawal + media fetch, CSRF cross-origin POST, rate limiting behind Nginx (verify two different IPs don't share quota!).
- [ ] **Content Verification:** Replace Western stock hero images, wire `/contact` form to real email/DB handler, confirm verified studio phone/email/address/social URLs, obtain legal sign-off on `/privacy-policy` & `/terms`.
- [ ] **Rollback Verification:** Tag release, test restoring MongoDB snapshot + rolling back previous `backend/` & `.next/` build with `pm2 reload` in < 5 minutes.
- [ ] **Cleanup:** Delete leftover test logs (`combined.log`, `error.log`), `backend/.tmp_test_db/`, `backend/uploads/` test fixtures, unused `hero-1..4.png`, and dead legacy files.
