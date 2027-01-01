# Sidana Studio — Private Event Photography & AI Face Recognition Platform

Private wedding & event photography delivery platform built with a cinematic dark black-and-gold **Next.js** frontend, a hardened **Node.js / Express 5** API and MongoDB-backed worker, **MongoDB** (native local in dev, MongoDB Atlas TLS in production), and a dedicated **Python FastAPI** computer-vision service (`fal/AuraFace-v1`, `512-d`).

> **Deployment Architecture:**
> - **Local development & testing:** Native Node.js, Python 3.12 (`uv`), and MongoDB — **no Docker required locally**.
> - **Production:** **One** standalone Docker Compose stack (`docker-compose.prod.yml`) on a single Ubuntu 24.04 VPS with **one** private environment file (`/etc/sidana/.env.production`) and external MongoDB Atlas. No staging server, no Redis, no Kubernetes, no SMS OTP.

---

## Architecture

- **Frontend (`frontend/`):** Next.js 16 (`output: 'standalone'`), React 19, TypeScript, Tailwind CSS 4, Three.js / React Three Fiber (optimized 3D wedding mandap, gallery corridor, interactive album). Reads `frontend/.env.local` in native dev; receives public `NEXT_PUBLIC_*` build args only in production Docker builds.
- **Application Backend (`backend/`):** Node.js 22, Express 5, Mongoose. Owns admin & invitation-link + keyed HMAC PIN auth, explicit biometric consent, 30-day retention, event isolation, media authorization, bulk ZIP downloads, and the standalone MongoDB-backed indexing worker (`src/worker.js`). Reads `backend/.env` in native dev.
- **Dedicated AI Engine (`ai-engine/`):** Python 3.12, FastAPI, ONNX Runtime (CPU), OpenCV, NumPy, Pillow. Reads `ai-engine/.env` in native dev; runs on an `internal: true` zero-egress Docker network in production with constant-time `X-Internal-AI-Key` auth. See [ai-engine/models/README.md](ai-engine/models/README.md) for checksums and commercial licensing status.
- **Database & Storage:** Native local MongoDB in development (`--port 27018`), external MongoDB Atlas TLS in production (no MongoDB container). Private filesystem storage served strictly through authorized `/api/media/*` endpoints.
- **Reverse Proxy (`nginx/nginx.conf`):** Production-only Nginx terminating HTTPS (443), enforcing upload size limits and rate limits, serving gzip-compressed 3D `.glb` assets (`model/gltf-binary`), and blocking `/uploads`, `/logs`, `/v1/`, and `/docs`.

---

## Directory Structure

```text
Sidana Studio/
├── frontend/                   # Next.js 16 standalone frontend + Dockerfile + .dockerignore
├── backend/                    # Express 5 API & worker (shared Dockerfile) + .dockerignore
├── ai-engine/                  # Python 3.12 FastAPI AI service + Dockerfile + .dockerignore
├── nginx/
│   └── nginx.conf              # Production HTTPS reverse proxy config
├── scripts/
│   └── check_env_parity.ps1    # Read-only native dev env parity check (no secrets printed)
├── docker-compose.prod.yml     # Single standalone production Compose stack (Atlas ONLY)
├── .env.production.example     # Single sanitized production env template
├── ecosystem.config.cjs        # Optional non-container PM2 fallback
├── .gitignore
├── .gitattributes
└── README.md
```

---

## Native Local Development (No Docker)

Each service loads its own private, Git-ignored environment file natively — **no root `.env` file is required**:
- `backend/.env` (template: `backend/.env.example`)
- `frontend/.env.local` (template: `frontend/.env.example`)
- `ai-engine/.env` (template: `ai-engine/.env.example`)

### One-Time Install
```powershell
# Frontend
cd frontend; npm ci

# Backend
cd ..\backend; npm ci

# Python AI Engine
cd ..\ai-engine
uv venv --python 3.12 .venv
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
.venv\Scripts\python.exe scripts/download_models.py --auraface
```

### Startup (5 Terminals)
1. **MongoDB:** `& "C:\Program Files\MongoDB\Server\7.0\bin\mongod.exe" --dbpath "D:\Sidana Studio\local-archive\local-data\mongodb_data" --port 27018 --bind_ip 127.0.0.1`
2. **Python AI Engine:** `cd ai-engine; .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001`
3. **Backend API:** `cd backend; npm run dev`
4. **AI Worker:** `cd backend; npm run worker`
5. **Frontend:** `cd frontend; npm run dev`

Optional parity check (never prints secret values):
```powershell
.\scripts\check_env_parity.ps1
```

---

## Automated Testing (Native)

```powershell
# Frontend
cd frontend; npm run lint; npx tsc --noEmit; npm run build

# Backend (isolated test DB)
cd ..\backend; node --import ./test/_testEnv.js --test --test-concurrency=1 test/**/*.test.js

# Python AI Engine
cd ..\ai-engine; .venv\Scripts\python.exe -m pytest tests/test_ai_engine.py -v
```

---

## Single Production Deployment (Ubuntu 24.04 VPS + Docker Compose)

> **Release Blocker Notice:** Do **not** launch commercially until `scrfd_10g_bnkps.onnx` licensing clearance/replacement (see [ai-engine/models/README.md](ai-engine/models/README.md)) and Linux container build verification are completed.

1. Pre-create persistent host directories owned by UID/GID `1001:1001`:
   - `/var/lib/sidana/prod/uploads` (`chmod 700`)
   - `/var/lib/sidana/prod/models` (contains verified `auraface/*.onnx`, readable by `1001`)
   - `/var/log/sidana/prod` (`chmod 700`)
2. Create `/etc/sidana/.env.production` (`chmod 600`) from `.env.production.example` with real HTTPS origins, MongoDB Atlas URI, and unique `openssl rand -hex 64` secrets.
3. Replace `YOUR_PRODUCTION_DOMAIN` in `nginx/nginx.conf` and issue Let's Encrypt certificates. Restrict access (IP allowlist or Basic Auth) during initial hosted verification.
4. Validate configuration quietly (never prints secrets), build with an immutable tag, and start:
   ```bash
   docker compose -f docker-compose.prod.yml --env-file /etc/sidana/.env.production config --quiet
   IMAGE_TAG=1.0.0 docker compose -f docker-compose.prod.yml --env-file /etc/sidana/.env.production build
   IMAGE_TAG=1.0.0 docker compose -f docker-compose.prod.yml --env-file /etc/sidana/.env.production up -d
   docker compose -f docker-compose.prod.yml exec nginx nginx -t
   ```
5. Keep previous known-good `IMAGE_TAG` images for instant rollback (`IMAGE_TAG=<prev> docker compose -f docker-compose.prod.yml --env-file /etc/sidana/.env.production up -d`). Back up MongoDB Atlas continuously and `/var/lib/sidana/prod/uploads` daily to encrypted off-VPS storage.

`ecosystem.config.cjs` is retained solely as an optional non-container PM2 fallback.
