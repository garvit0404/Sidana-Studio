# Sidana Studio — Private Event Photography & AI Face Recognition Platform

Private wedding & event photography delivery platform built with a warm editorial **Next.js** frontend, a hardened **Node.js / Express 5** API and MongoDB-backed worker, **MongoDB** (local in dev, MongoDB Atlas in production), and a dedicated **Python FastAPI** computer-vision service powered by **`fal/AuraFace-v1`** (`512-d`).

> **Environments:** Local development/testing and Production only (no staging environment). No Redis, BullMQ, Kubernetes, or SMS OTP is required. **Docker Compose** is the primary deployment strategy; PM2 (`ecosystem.config.cjs`) is retained only as a documented non-container fallback.

---

## Architecture

- **Frontend (`frontend/`):** Next.js 16 (`output: 'standalone'`), React 19, TypeScript, Tailwind CSS 4. Preserves warm ivory/terracotta editorial design and official **Sidana Studio** (Ellenabad, Haryana) business info via `src/config/business.ts`. Verified WhatsApp-style mirrored front-camera live & confirmation preview with natural non-mirrored JPEG uploads (`CameraSelfieCapture.tsx`).
- **Application Backend (`backend/`):** Node.js 22, Express 5, Mongoose. Owns authentication (admin + private invitation link + keyed HMAC PIN), explicit biometric consent, 30-day retention, event isolation, media authorization, bulk ZIP downloads, and the standalone MongoDB-backed indexing worker (`src/worker.js`).
- **Dedicated AI Engine (`ai-engine/`):** Python 3.12, FastAPI, ONNX Runtime (CPU), OpenCV, NumPy, Pillow. Internal-only (`ai_internal_net`, `internal: true` in Docker; loopback `127.0.0.1:8001` in native dev) with constant-time `X-Internal-AI-Key` auth. Active model version: `fal-auraface-v1-scrfd10g-glintr100-512d` (`512-d`, threshold `0.43`, adaptive overlapping 2×2 tiling + optional multi-frame burst consistency guard).
- **Database & Storage:** MongoDB (`mongo:7.0.16` in local Compose on loopback `127.0.0.1:27019`, MongoDB Atlas TLS in production — no production MongoDB container). Versioned `PhotoFace` records (`{ event, photo, 'metadata.modelVersion' }`). Private local filesystem storage served strictly through authorized `/api/media/*` endpoints.
- **Reverse Proxy (`nginx/`):** Terminates HTTPS in production and routes `/` → `frontend:3000` and `/api/` → `backend:5000`, blocking `/uploads`, `/logs`, `/v1/`, and `/docs`.

Legacy rollback providers (`RECOGNITION_ENGINE=onnx` and `face-api`) remain preserved in `backend/src/services/recognition/` behind explicit feature flags.

---

## Directory Structure

```text
Sidana Studio/
├── frontend/                   # Next.js 16 standalone frontend + Dockerfile + .dockerignore
├── backend/                    # Express 5 API & worker (shared Dockerfile) + .dockerignore
├── ai-engine/                  # Python 3.12 FastAPI AI service + Dockerfile + .dockerignore
├── nginx/                      # nginx.conf (prod) & nginx.local.conf (local Compose)
├── scripts/                    # Cross-service helper utilities (check_env_parity.ps1)
├── docs/phase-4/               # Consolidated Phase 4 / 4.1 reports & deployment runbook
├── docker-compose.yml          # Local Docker Compose (includes isolated MongoDB 7)
├── docker-compose.prod.yml     # Standalone Production Compose (Atlas ONLY, NO Mongo container)
├── .env.docker.local.example   # Sanitized local Compose env template
├── .env.production.example     # Sanitized production Compose env template
├── DOCKER_CONTAINERIZATION_REPORT.md
├── ecosystem.config.cjs        # Non-container PM2 fallback only
├── .gitignore
├── .gitattributes
└── README.md
```

---

## Quick Start — Docker Compose (Primary)

### Prerequisites
- Docker Engine + Docker Compose v2 (`docker compose version`)
- Verified AuraFace weights installed locally under `./ai-engine/models/auraface/` (never baked into images)

### Local Containerized Setup
```bash
# 1. Create local env file from template and fill strong random values
cp .env.docker.local.example .env.docker.local

# 2. Download verified AI model weights (one-time)
cd ai-engine
python scripts/download_models.py --auraface
cd ..

# 3. Validate Compose config & build images
docker compose --env-file .env.docker.local config
docker compose --env-file .env.docker.local build

# 4. Start all local services (Nginx on http://127.0.0.1:8080, MongoDB on 127.0.0.1:27019)
docker compose --env-file .env.docker.local up -d

# 5. Check health & logs
docker compose --env-file .env.docker.local ps
docker compose --env-file .env.docker.local logs -f --tail=100
```

> **Safety:** Never run `docker compose down -v` against persistent volumes you want to retain.

### Production Compose (Ubuntu 24.04 VPS — After All Release Blockers Clear)
```bash
# Uses external MongoDB Atlas TLS ONLY — NO MongoDB container
docker compose -f docker-compose.prod.yml --env-file /etc/sidana/.env.production config
docker compose -f docker-compose.prod.yml --env-file /etc/sidana/.env.production up -d --build
```
See [Production Deployment Runbook](docs/phase-4/PRODUCTION_DEPLOYMENT_RUNBOOK.md) for non-root storage setup, TLS certificates, backups, rollback, and troubleshooting.

---

## Non-Container Local Development (Fallback)

```powershell
# Frontend
cd frontend; npm ci

# Backend
cd ..\backend; npm ci

# Python AI Engine (uv or Python 3.12)
cd ..\ai-engine
uv venv --python 3.12 .venv
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
.venv\Scripts\python.exe scripts/download_models.py --auraface
```

Startup (5 terminals):
1. **MongoDB:** `mongod --dbpath "D:\Sidana Studio\mongodb_data" --port 27018 --bind_ip 127.0.0.1`
2. **Python AI Engine:** `cd ai-engine; .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001`
3. **Backend API:** `cd backend; npm run dev`
4. **AI Worker:** `cd backend; npm run worker`
5. **Frontend:** `cd frontend; npm run dev`

---

## Automated Testing

```powershell
# Frontend (run standalone to avoid CPU contention)
cd frontend; npm run lint; npx tsc --noEmit; npm run build

# Backend (isolated sidana-test DB)
cd ..\backend; node --import ./test/_testEnv.js --test --test-concurrency=1 test/**/*.test.js

# Python AI Engine
cd ..\ai-engine; .venv\Scripts\python.exe -m pytest -v
```

---

## Documentation

- [Docker Containerization Report](DOCKER_CONTAINERIZATION_REPORT.md)
- [Production Deployment Runbook](docs/phase-4/PRODUCTION_DEPLOYMENT_RUNBOOK.md)
- [Production Readiness Report](docs/phase-4/PRODUCTION_READINESS_REPORT.md)
- [Git Readiness & Security Audit](docs/phase-4/GIT_READINESS_AND_SECURITY.md)
- [Repository Audit & Cleanup](docs/phase-4/REPOSITORY_AUDIT_AND_CLEANUP.md)
- [Final Regression Test Results](docs/phase-4/FINAL_REGRESSION_TEST_RESULTS.md)
