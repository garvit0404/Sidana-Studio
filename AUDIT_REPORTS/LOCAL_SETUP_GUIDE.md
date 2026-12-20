# Sidana Studios — Local Development Setup Guide

**Date:** December 20, 2026

---

## 1. Prerequisites
- **Node.js:** `v20.18+ LTS` or `v22 LTS` recommended (local audit ran on **`v24.13.0`**, npm **`11.3.0`**; note `canvas@3.2.3` native build compatibility should be verified if switching versions).
- **MongoDB:** `7.0+` installed locally (`mongod`) **OR** an isolated MongoDB Atlas dev cluster (never point local dev at production!).
- **AI Models:** Already bundled in `backend/src/models/face-api/` (`11.89 MB`). *(Remove leftover 0-byte `ssd_mobilenetv1.json` during cleanup.)*
- **OS Build Tools (Linux/Ubuntu 24.04 only, for `canvas`):**
  ```bash
  sudo apt-get update && sudo apt-get install -y \
    build-essential libcairo2-dev libpango1.0-dev \
    libjpeg-dev libgif-dev librsvg2-dev pkg-config python3
  ```

---

## 2. Exact Installation Commands (Use Existing Lockfiles)

```bash
# 1. Backend
cd backend
npm ci

# 2. Frontend (MUST include devDependencies for TypeScript & Tailwind build)
cd ../frontend
npm ci
```

*(Root `package.json` only holds `concurrently`; `npm install` at root is optional.)*

---

## 3. Environment Setup

### Backend (`backend/.env`)
Copy `backend/.env.example` → `backend/.env` and set **development-only** values:
```bash
PORT=5000
NODE_ENV=development
FRONTEND_URL=http://localhost:3000
MONGODB_URI=mongodb://127.0.0.1:27017/sidana-dev

# Generate 64-byte hex secrets locally:
# node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
JWT_SECRET=<64-byte-hex>
COOKIE_SECRET=<64-byte-hex>
CSRF_SECRET=<64-byte-hex>
DOWNLOAD_SECRET=<64-byte-hex>
PIN_SECRET=<64-byte-hex>
ADMIN_SECRET_KEY=<min-16-char-dev-passphrase>

MATCH_THRESHOLD=0.70
FACE_DETECTION_MAX_DIM=1024
QUEUE_CONCURRENCY=1
QUEUE_MAX_ATTEMPTS=3
UPLOAD_BATCH_SIZE=50

UPLOAD_PATH=uploads/
ORIGINALS_PATH=uploads/originals/
THUMBNAILS_PATH=uploads/thumbnails/
PREVIEWS_PATH=uploads/previews/
FACES_PATH=uploads/faces/
TEMP_PATH=uploads/temp/
MODELS_PATH=src/models/face-api/
```

### Frontend (`frontend/.env.local`)
Copy `frontend/.env.example` → `frontend/.env.local` and set:
```bash
NEXT_PUBLIC_API_URL=http://localhost:5000/api
NEXT_PUBLIC_APP_NAME="Sidana Studios"
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

> **Note:** On local audit, `backend/.env` was missing `FRONTEND_URL` and `TEMP_PATH` (dev defaults mask it). Set both explicitly.

---

## 4. Create Local Storage Directories

```bash
cd backend
mkdir -p uploads/originals uploads/thumbnails uploads/previews uploads/faces uploads/temp uploads/exports
```

---

## 5. Run Both Applications Locally

### Start MongoDB (Windows PowerShell example using isolated folder)
```powershell
& "C:\Program Files\MongoDB\Server\7.0\bin\mongod.exe" --dbpath "D:\Sidana Studio\mongodb_data" --port 27017 --bind_ip 127.0.0.1
```

### Start Backend (Terminal 1)
```bash
cd backend
npm run dev
# Expected: "Server running on port 5000", "Face recognition models loaded successfully"
```

### Start Frontend (Terminal 2)
```bash
cd frontend
npm run dev
# Expected: http://localhost:3000
```

*(Alternatively, from repo root after installing root `concurrently`: `npm run dev`.)*

---

## 6. Local URLs & Verification Steps

| Purpose | URL |
|---|---|
| Homepage | `http://localhost:3000/` |
| Public Gallery | `http://localhost:3000/gallery` |
| Guest Photo Access (Invite/PIN) | `http://localhost:3000/access-photos` |
| Dynamic Invite Link | `http://localhost:3000/invite/<CODE>?token=<TOKEN>` |
| Guest Dashboard | `http://localhost:3000/dashboard` |
| Admin Panel | `http://localhost:3000/admin` (enter `ADMIN_SECRET_KEY`) |
| Backend Liveness | `http://localhost:5000/api/health/live` |
| Backend Readiness | `http://localhost:5000/api/health/ready` |

### Checks & Test Commands
```bash
# Backend automated tests (uses isolated DB on port 27018!)
# Start mongod on --port 27018 first, then:
cd backend
npm test

# Frontend TypeScript check
cd frontend
npx tsc --noEmit

# Frontend ESLint (currently fails with 7 errors, 14 warnings)
npm run lint

# Frontend production build
npm run build
npm run start
```

---

## 7. Common Troubleshooting
- **Test suite fails with `ECONNREFUSED 127.0.0.1:27018`:** Backend test files hardcode port **`27018`** (`sidana-test`), not `27017`. Start `mongod` on `--port 27018` for `npm test`.
- **Admin login returns 401/500:** Ensure `ADMIN_SECRET_KEY` is at least 16 chars in `backend/.env` and backend was restarted after editing `.env`.
- **Images fail on `/dashboard` in HTTPS tunnel:** Set `NEXT_PUBLIC_API_URL` to the public HTTPS `/api` URL and configure `ALLOWED_ORIGINS` on backend.
- **Models fail to load:** Verify `backend/src/models/face-api/` has the 3 manifest JSON files + 5 shard files (`~11.89 MB`). Re-run `node scripts/downloadModels.js` from `backend/` if missing.
- **Do NOT put `test` in your deployment directory path** (e.g. `/var/www/sidana-test`) until `envValidator.js:38` is fixed!
