# Sidana Studios — Environment Variables Specification

**Date:** December 20, 2026  
**Security Notice:** **Safe placeholders ONLY** — zero real credentials are included in this document. Never commit `.env`, `.env.local`, or `.env.production` files.

---

## 1. Backend Environment Variables (`backend/.env`)

| Variable | Required | Dev | Staging | Production | Purpose & Notes |
|---|---|---|---|---|---|
| `NODE_ENV` | **Yes** | `development` | `production` | `production` | Controls cookie `secure`/`sameSite`, CORS dev allowlist, error stacks. *(Note: do not use `staging` until `authController.js:51` hardcoded test OTP guard is removed!)* |
| `PORT` | Optional | `5000` | `5000` | `5000` | Express HTTP port (bind to `127.0.0.1` behind Nginx). |
| `FRONTEND_URL` | **Yes (Prod)** | `http://localhost:3000` | `https://staging.example.com` | `https://sidanastudios.com` | Strict CORS allowlist + invite link base URL (`must be https://` in prod). |
| `ALLOWED_ORIGINS` | Optional | empty | `https://staging.example.com` | `https://www.sidanastudios.com` | Comma-separated extra trusted CORS origins. |
| `MONGODB_URI` | **Yes** | `mongodb://127.0.0.1:27017/sidana-dev` | `mongodb+srv://<user>:<pass>@<staging-cluster>/sidana_staging` | `mongodb+srv://<user>:<pass>@<prod-cluster>/sidana_prod` | Separate DB per environment! *(Note: `envValidator.js` also accepts `MONGO_URI` alias, `db.js` only reads `MONGODB_URI`.)* |
| `JWT_SECRET` | **Yes** | `<64-byte-hex>` | `<64-byte-hex-unique>` | `<64-byte-hex-unique>` | Min 32 chars. Signs session JWTs. |
| `COOKIE_SECRET` | **Yes** | `<64-byte-hex>` | `<64-byte-hex-unique>` | `<64-byte-hex-unique>` | Min 32 chars. `cookie-parser` secret. |
| `CSRF_SECRET` | **Yes** | `<64-byte-hex>` | `<64-byte-hex-unique>` | `<64-byte-hex-unique>` | Min 32 chars. Validated at startup. |
| `DOWNLOAD_SECRET` | **Yes** | `<64-byte-hex>` | `<64-byte-hex-unique>` | `<64-byte-hex-unique>` | Min 32 chars. HMAC download grant signing. |
| `PIN_SECRET` | **Yes** | `<64-byte-hex>` | `<64-byte-hex-unique>` | `<64-byte-hex-unique>` | Min 32 chars. HMAC-SHA256 keyed PIN hashing. |
| `ADMIN_SECRET_KEY` | **Yes** | `<min-16-char-dev-key>` | `<min-24-char-unique>` | `<min-32-char-unique>` | Admin login master key. Rotate uniquely per environment! |
| `MATCH_THRESHOLD` | Optional | `0.70` | `0.70` | `0.70` | Cosine similarity threshold (requires real-photo calibration!). |
| `FACE_DETECTION_MAX_DIM` | Optional | `1024` | `1024` | `1024` | Sharp max resize dimension before face detection. |
| `QUEUE_CONCURRENCY` | Optional | `1` | `1` | `1` | Keep `1` on 2 vCPU / 4 GB VPS. |
| `QUEUE_MAX_ATTEMPTS` | Optional | `3` | `3` | `3` | Retry limit before marking photo `failed`. |
| `QUEUE_BACKOFF_MS` | Optional | `2000` | `2000` | `2000` | Base exponential retry backoff. |
| `UPLOAD_BATCH_SIZE` | Optional | `50` | `25` | `25` | Referenced in `resourceMonitor.js`. |
| `UPLOAD_PATH` | Optional | `uploads/` | `/var/lib/sidana-staging/uploads/` | `/var/lib/sidana-prod/uploads/` | Separate private directory per environment (`chmod 700`). |
| `ORIGINALS_PATH` | Optional | `uploads/originals/` | `/var/lib/sidana-staging/uploads/originals/` | `/var/lib/sidana-prod/uploads/originals/` | Master originals. |
| `THUMBNAILS_PATH` | Optional | `uploads/thumbnails/` | `/var/lib/sidana-staging/uploads/thumbnails/` | `/var/lib/sidana-prod/uploads/thumbnails/` | Thumbnail derivatives. |
| `PREVIEWS_PATH` | Optional | `uploads/previews/` | `/var/lib/sidana-staging/uploads/previews/` | `/var/lib/sidana-prod/uploads/previews/` | Preview derivatives. |
| `FACES_PATH` | Optional | `uploads/faces/` | `/var/lib/sidana-staging/uploads/faces/` | `/var/lib/sidana-prod/uploads/faces/` | Guest selfie temp directory (currently unused by `uploadMiddleware.js`!). |
| `TEMP_PATH` | Optional | `uploads/temp/` | `/var/lib/sidana-staging/uploads/temp/` | `/var/lib/sidana-prod/uploads/temp/` | Resumable upload `.part` files (same filesystem as `ORIGINALS_PATH`!). |
| `MODELS_PATH` | Optional | `src/models/face-api/` | `src/models/face-api/` | `src/models/face-api/` | Path to face-api model weights. |
| `STORAGE_DRIVER` | Optional | `local` | `local` | `local` | Must be `local` (`s3` throws disabled error). *Note: root `.env.production.example` wrongly calls this `STORAGE_TYPE`!* |
| `TEST_MONGO_URI` | Test only | `mongodb://127.0.0.1:27018/sidana-test` | — | — | Isolated test DB URI. |

### Legacy / Unused Variables Found (Safe to Remove After Cleanup)
- `OTP_EXPIRY` (legacy SMS OTP — still in local `backend/.env`)
- `SMS_PROVIDER`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` (dead `smsService.js` — still in root `.env.production.example`)
- `DISABLE_REDIS` (only in `benchmark_ingestion.js` & tests)
- `STORAGE_TYPE` (typo in root `.env.production.example`; code reads `STORAGE_DRIVER`)
- `MONGO_URI` (alias only in `envValidator.js`; `db.js` reads `MONGODB_URI`)

---

## 2. Frontend Environment Variables (`frontend/.env.local` / `.env.production`)

| Variable | Required | Dev | Staging | Production | Purpose |
|---|---|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | **Yes** | `http://localhost:5000/api` | `https://staging.example.com/api` | `https://sidanastudios.com/api` | Same-origin reverse-proxy API base URL (baked in at `next build` time!). |
| `NEXT_PUBLIC_APP_NAME` | Optional | `"Sidana Studios"` | `"Sidana Studios (Staging)"` | `"Sidana Studios"` | Public app branding label. |
| `NEXT_PUBLIC_APP_URL` | Optional | `http://localhost:3000` | `https://staging.example.com` | `https://sidanastudios.com` | Public canonical frontend origin. |

> **Security Check:** Zero secrets are exposed via `NEXT_PUBLIC_*` prefixes in `frontend/src/`.

---

## 3. Secret Generation Command
```bash
node -e "for (const k of ['JWT_SECRET','COOKIE_SECRET','CSRF_SECRET','DOWNLOAD_SECRET','PIN_SECRET']) console.log(k + '=' + require('crypto').randomBytes(64).toString('hex'))"
node -e "console.log('ADMIN_SECRET_KEY=' + require('crypto').randomBytes(24).toString('base64url'))"
```
