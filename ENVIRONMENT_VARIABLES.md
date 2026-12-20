# SIDANA STUDIOS — ENVIRONMENT VARIABLES CATALOGUE & SECURITY GUIDE

**Release:** V1.0 Production Readiness  
**Target Environment:** Node.js 20+ Express Backend & Next.js 16 Frontend  
**Policy:** Never commit real secrets to source control. Use this guide to configure `.env` on production servers.

---

## 1. BACKEND ENVIRONMENT VARIABLES (`backend/.env`)

All variables in this section must be defined in `backend/.env`. On server startup, `backend/src/config/envValidator.js` validates these parameters and terminates execution if any required secret is missing or insecure.

| Variable Name | Type | Sensitivity | Minimum Length | Safe Example Value | Description |
|---|---|---|---|---|---|
| `PORT` | Number | Low | - | `5000` | Port on which the Express server listens. |
| `NODE_ENV` | String | Medium | - | `production` | Set to `production` in production. Enforces secure cookies (`SameSite`, `Secure`), hides stack traces, and rejects dev origins. |
| `FRONTEND_URL` | String (URL) | Medium | - | `https://sidanastudios.com` | Canonical public URL of the Next.js frontend. Used for strict CORS whitelisting and invitation links. |
| `ALLOWED_ORIGINS` | String (CSV) | Medium | - | `https://admin.sidanastudios.com` | Optional comma-separated list of additional trusted origins allowed to make credentialed CORS requests. |
| `MONGODB_URI` | String | High | - | `mongodb://127.0.0.1:27017/sidana-studios` | MongoDB connection URI. Supports standalone instances, replica sets, or MongoDB Atlas connection strings. |
| `JWT_SECRET` | String (Hex) | **Critical** | $\ge 32$ chars | *See Generator Below* | Secret key used to sign and verify session JWTs stored in HttpOnly cookies (`sidana_session`). |
| `COOKIE_SECRET` | String (Hex) | **Critical** | $\ge 32$ chars | *See Generator Below* | Secret key used by `cookie-parser` for cryptographically signing HTTP cookies. |
| `DOWNLOAD_SECRET` | String (Hex) | **Critical** | $\ge 32$ chars | *See Generator Below* | HMAC-SHA256 key used to sign short-lived, event-scoped photograph download grants. |
| `CSRF_SECRET` | String (Hex) | **Critical** | $\ge 32$ chars | *See Generator Below* | Secret key used to validate double-submit CSRF tokens on state-changing API mutations. |
| `PIN_SECRET` | String (Hex) | **Critical** | $\ge 32$ chars | *See Generator Below* | Server-side key used for keyed HMAC-SHA256 hashing of guest invitation PINs before database storage. |
| `ADMIN_SECRET_KEY` | String | **Critical** | $\ge 16$ chars | *See Generator Below* | Master studio administrator passkey required for studio staff and photographers to sign in. |
| `QUEUE_CONCURRENCY` | Number | Low | - | `1` | Number of photos processed concurrently by the in-process queue. Keep at `1` for systems with $\le 4\text{ GB}$ RAM. |
| `QUEUE_MAX_ATTEMPTS` | Number | Low | - | `3` | Maximum automatic retries for photos that fail during background processing due to transient errors. |
| `QUEUE_BACKOFF_MS` | Number | Low | - | `2000` | Base exponential backoff duration in milliseconds for retried photo processing jobs. |
| `MATCH_THRESHOLD` | Number | Medium | - | `0.70` | Minimum cosine similarity required to authorize a photo to a guest (0.70 calibrated to prioritize privacy by minimizing False Acceptance Rate while maintaining strong recall). |
| `FACE_DETECTION_MAX_DIM` | Number | Low | - | `1024` | Maximum pixel dimension to which photos are scaled before running TensorFlow face inference to bound memory. |
| `UPLOAD_BATCH_SIZE` | Number | Low | - | `50` | Maximum number of photos accepted in a single batch upload request. |
| `UPLOAD_PATH` | String (Path) | Low | - | `uploads/` | Base directory for private file uploads (outside web root). |
| `ORIGINALS_PATH` | String (Path) | Low | - | `uploads/originals/` | Private directory where full-resolution master photographs are stored. |
| `THUMBNAILS_PATH` | String (Path) | Low | - | `uploads/thumbnails/`| Private directory where 160px micro-thumbnails are stored. |
| `PREVIEWS_PATH` | String (Path) | Low | - | `uploads/previews/`  | Private directory where 600px/1024px watermarked previews are stored. |
| `FACES_PATH` | String (Path) | Low | - | `uploads/faces/`     | Storage path for face crops (if enabled). |
| `MODELS_PATH` | String (Path) | Low | - | `src/models/face-api/`| Local path where `@vladmandic/face-api` model weights and manifests reside. |

---

## 2. FRONTEND ENVIRONMENT VARIABLES (`frontend/.env.production`)

All variables in this section must be defined in `frontend/.env.production` during the Next.js build:

| Variable Name | Type | Sensitivity | Safe Example Value | Description |
|---|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | String (URL) | Low | `https://sidanastudios.com/api` | Base URL of the backend Express API for client-side fetches. |
| `NEXT_PUBLIC_APP_NAME` | String | Low | `Sidana Studios` | Branding title displayed across UI headers and metadata. |
| `NEXT_PUBLIC_APP_URL` | String (URL) | Low | `https://sidanastudios.com` | Canonical public URL used for SEO OpenGraph tags, canonical links, and manifest. |

---

## 3. PRODUCTION CRYPTOGRAPHIC SECRET GENERATION

For production deployments, generate unique 64-byte hex strings for all secret keys using standard Node.js or OpenSSL utilities:

### Option A: Using Node.js CLI (Platform Independent)
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

### Option B: Using OpenSSL (Linux / macOS)
```bash
openssl rand -hex 64
```

### Option C: Automated Shell Configuration Script
```bash
#!/usr/bin/env bash
# Generates a sanitized .env file with fresh cryptographically secure keys
cat <<EOF > backend/.env
PORT=5000
NODE_ENV=production
FRONTEND_URL=https://sidanastudios.com
MONGODB_URI=mongodb://127.0.0.1:27017/sidana-studios

# Cryptographic Keys (Generated $(date -u +'%Y-%m-%dT%H:%M:%SZ'))
JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(64).toString('hex'))")
COOKIE_SECRET=$(node -e "console.log(require('crypto').randomBytes(64).toString('hex'))")
DOWNLOAD_SECRET=$(node -e "console.log(require('crypto').randomBytes(64).toString('hex'))")
CSRF_SECRET=$(node -e "console.log(require('crypto').randomBytes(64).toString('hex'))")
PIN_SECRET=$(node -e "console.log(require('crypto').randomBytes(64).toString('hex'))")
ADMIN_SECRET_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")

# Processing Bounds
QUEUE_CONCURRENCY=1
QUEUE_MAX_ATTEMPTS=3
MATCH_THRESHOLD=0.70
FACE_DETECTION_MAX_DIM=1024
EOF
echo "Production backend/.env generated successfully."
```
