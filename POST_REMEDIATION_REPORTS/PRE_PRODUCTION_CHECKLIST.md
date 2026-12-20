# Sidana Studios — Pre-Production Checklist

**Date:** December 20, 2026

## A. Completed & Verified Locally

- [x] Safe Git baseline checkpoint created (`.tmp_test_db/`, logs, `.env`, uploads excluded).
- [x] Zero critical/high production dependency vulnerabilities (`frontend`: `0`, `backend`: `0C/0H/3M`).
- [x] `envValidator.js` hardened (no `argv` bypass, no fallback secrets, exact hostname checks).
- [x] `adminLogin` restricted to pre-provisioned `role: 'admin'` accounts only.
- [x] Intra-event & cross-event thumbnail/preview/original/bulk download authorization enforced.
- [x] Canonical `storageService.resolveStoredPath()` with symlink defense on all media/download paths.
- [x] High-entropy invitation `?token=` required + PIN + atomic lockout + revoked membership defense.
- [x] Legacy OTP routes removed (`/send-otp` & `/verify-otp` return `404`).
- [x] Explicit unchecked biometric consent checkbox in `/dashboard` UI + backend enforcement.
- [x] Sensitive browser caching blocked (`sw.js` v2 allowlist + `Cache-Control: private, no-store`).
- [x] Detailed `/api/health` gated behind authenticated admin; `/live` & `/ready` safe publicly.
- [x] Standalone MongoDB-backed AI worker (`backend/src/worker.js`) created and PM2 config prepared.
- [x] Log rotation (`10 MB × 5`) & redaction verified; 4 pre-remediation unrotated logs removed locally.
- [x] Frontend `npm run lint` (`0 errors, 0 warnings`), `npx tsc --noEmit` (`0`), `next build` (`13/13`).
- [x] Backend `npm test` (`120/120 PASS`), 42/42 `node --check` syntax checks PASS.
- [x] Headless Chromium 121-viewport responsive audit (`0` overflows, `0` nested `<main>`, `0` broken images, `0` exceptions) & authenticated admin/guest E2E smoke test PASS.
- [x] `POST /api/contact` wired to MongoDB (no fake success).
- [x] `nginx/nginx.conf`, `ecosystem.config.cjs`, `.env` templates, and `DISASTER_RECOVERY.md` updated.

## B. Required Before Staging / Pre-Production Sign-Off

- [ ] Provision Ubuntu 24.04 DreamHost VPS (configure `ufw` allowing only `22/80/443`, add `2 GB` swap buffer).
- [ ] Provision separate `sidana_staging` and `sidana_prod` MongoDB Atlas databases and users.
- [ ] Generate fresh unique secrets for staging and production (never reuse local test keys).
- [ ] Verify native build of `canvas` and `sharp` on Ubuntu 24.04.
- [ ] Validate `nginx/nginx.conf` with `nginx -t` and issue Let's Encrypt TLS certificate.
- [ ] Run staging smoke test + backup restore drill + PM2 reboot persistence check (`pm2 startup` / `pm2 save`).
- [ ] Check whether pre-remediation logs/history were ever pushed/shared externally; rotate any exposed credentials immediately.

## C. Mandatory Production Launch Gates (Owner / Real-World Actions)

- [ ] **Real-photo AI calibration:** Benchmark `MATCH_THRESHOLD` & `FACE_DETECTION_MIN_CONFIDENCE` on consented real Indian wedding photos (optimize to minimize false positives).
- [ ] **Physical-device testing:** Test camera selfie capture, orientation, keyboard viewport, and cookie login on physical iOS Safari and Android Chrome over HTTPS.
- [ ] **VPS capacity benchmark:** Run realistic upload + indexing + ZIP download test on DreamHost VPS and monitor 75 GB NVMe disk headroom (`3,000–4,000` high-res photos consume ~35–65 GB!).
- [ ] **Content & Legal sign-off:** Replace Western stock hero photos with authentic Indian wedding photos; replace placeholder phone/email/address/social links; finalize legal review of `/privacy-policy` and `/terms`.
