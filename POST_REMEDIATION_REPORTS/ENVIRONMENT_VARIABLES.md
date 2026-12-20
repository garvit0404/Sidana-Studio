# Sidana Studios — Environment Variables Reference

**Date:** December 20, 2026  
**Security Rule:** NEVER commit real `.env` files, secrets, or MongoDB credentials. Never place private secrets inside `NEXT_PUBLIC_*` variables.

---

## 1. Backend Environment Variables

Synchronized across `backend/.env.example`, `backend/.env.staging.example`, and root `.env.production.example`.

| Variable | Required | Validation / Constraint | Dev Example | Production / Staging Example |
|---|---|---|---|---|
| `NODE_ENV` | Yes | `development`, `test`, or `production` | `development` | `production` |
| `HOST` | No | Default `127.0.0.1` (keep loopback behind Nginx!) | `127.0.0.1` | `127.0.0.1` |
| `PORT` | Yes | HTTP listen port | `5000` | `5000` (prod) / `5001` (staging) |
| `TRUST_PROXY_HOPS` | No | Integer proxy hops (default `1` for single Nginx) | `1` | `1` |
| `FRONTEND_URL` | Yes (prod) | Must be `https://` in prod (except exact `localhost`/`127.0.0.1`) | `http://localhost:3000` | `https://gallery.sidanastudios.com` |
| `ALLOWED_ORIGINS` | No | Optional comma-separated extra trusted origins | *(empty)* | *(optional)* |
| `MONGODB_URI` | Yes (non-test) | Separate DB per env (`sidana_staging` vs `sidana_prod`) | `mongodb://127.0.0.1:27018/sidana-test` | `mongodb+srv://<user>:<pass>@<cluster>/sidana_prod?...` |
| `JWT_SECRET` | Yes | Unique, >= 32 chars (no placeholders in prod) | *(64-byte hex)* | *(unique 64-byte hex)* |
| `COOKIE_SECRET` | Yes | Unique, >= 32 chars | *(64-byte hex)* | *(unique 64-byte hex)* |
| `CSRF_SECRET` | Yes | Unique, >= 32 chars | *(64-byte hex)* | *(unique 64-byte hex)* |
| `DOWNLOAD_SECRET` | Yes | Unique, >= 32 chars (no fallback to `JWT_SECRET`) | *(64-byte hex)* | *(unique 64-byte hex)* |
| `PIN_SECRET` | Yes | Unique, >= 32 chars (HMAC key for guest PIN hashes) | *(64-byte hex)* | *(unique 64-byte hex)* |
| `ADMIN_SECRET_KEY` | Yes | >= 16 chars (dev) / **>= 24 chars (prod)** | *(random 24+ chars)* | *(unique strong passphrase)* |
| `PRIMARY_ADMIN_PHONE` | No | Restricts login when `phone` omitted to one admin | *(optional)* | `+919876543210` |
| `MATCH_THRESHOLD` | No | Finite float in `[0.50, 0.99]`; default `0.70` | `0.70` | *(calibrated via real photos)* |
| `FACE_DETECTION_MIN_CONFIDENCE` | No | Default `0.78` | `0.78` | *(calibrated via real photos)* |
| `FACE_DETECTION_MAX_DIM` | No | Max image dimension for detection; default `1024` | `1024` | `1024` |
| `WORKER_MODE` | No | `external` (PM2 worker) or `embedded` (single-process dev) | `external` | `external` |
| `QUEUE_CONCURRENCY` | No | Keep `1` on 2 vCPU / 4 GB VPS | `1` | `1` |
| `QUEUE_MAX_ATTEMPTS` | No | Max processing retries per photo | `3` | `3` |
| `UPLOAD_BATCH_SIZE` | No | Bounded batch size for manual batch processing | `25` | `25` |
| `DOWNLOAD_BULK_MAX_CONCURRENT` | No | Max simultaneous ZIP streams | `2` | `2` |
| `UPLOAD_PATH` | No | Root private storage dir (`chmod 700`) | `uploads/` | `/var/lib/sidana/prod/uploads` |
| `ORIGINALS_PATH` | No | Private original photos dir | `uploads/originals/` | `/var/lib/sidana/prod/uploads/originals` |
| `THUMBNAILS_PATH` | No | Private thumbnails dir | `uploads/thumbnails/` | `/var/lib/sidana/prod/uploads/thumbnails` |
| `PREVIEWS_PATH` | No | Private previews dir | `uploads/previews/` | `/var/lib/sidana/prod/uploads/previews` |
| `FACES_PATH` | No | Dedicated transient selfie dir | `uploads/faces/` | `/var/lib/sidana/prod/uploads/faces` |
| `TEMP_PATH` | No | Resumable upload `.part` dir | `uploads/temp/` | `/var/lib/sidana/prod/uploads/temp` |
| `MODELS_PATH` | No | Local face-api weights dir | `src/models/face-api` | `src/models/face-api` |
| `LOG_DIR` | No | Rotated log directory (`10 MB × 5`) | `logs/` | `/var/log/sidana/prod` |

**Removed Obsolete Variables:** `STORAGE_TYPE`, `SMS_PROVIDER`, `TWILIO_*`, `OTP_EXPIRY`, `REDIS_URL`, `DISABLE_REDIS`.

---

## 2. Frontend Public Environment Variables (Build-Time)

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Yes | Local: `http://localhost:5000/api`. VPS Nginx same-origin: `/api` (or `https://gallery.sidanastudios.com/api`). |
| `NEXT_PUBLIC_APP_NAME` | No | `"Sidana Studios"` |
| `NEXT_PUBLIC_APP_URL` | Yes | Public canonical URL (`https://gallery.sidanastudios.com`) |
