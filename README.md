# Sidana Studio — Private Event Photography & AI Face Recognition Platform

Private wedding & event photography delivery platform built with a cinematic dark black-and-gold **Next.js** frontend, a hardened **Node.js / Express 5** API and MongoDB-backed worker, **MongoDB** (native local in dev, MongoDB Atlas TLS in production), and a dedicated **Python FastAPI** computer-vision service (`fal/AuraFace-v1`, `512-d`).

> **Single-Environment Architecture:**
> - **Local development & testing:** Native Node.js, Python 3.12 (`uv`), MongoDB, and Ngrok — **no Docker required locally**.
> - **Production:** **One** Ubuntu 24.04.5 LTS VPS (`2 vCPU / 7.8 GiB RAM / 145 GB`) at `/opt/sidana-studio` running **one** standalone `docker-compose.prod.yml` pulling prebuilt private GHCR images, configured by **one** private environment file (`/etc/sidana/.env.production`), with external MongoDB Atlas TLS. **No staging server, no Redis, no Kubernetes, no SMS OTP.**

---

## Git Workflow (GitHub Flow)

- **`main`** is the sole stable production branch. **Never push directly to `main`.**
- Use temporary branches: **`feature/*`**, **`fix/*`**, **`hotfix/*`** (no permanent `develop` branch).
- Open a Pull Request into `main`; merge only after all required CI checks pass and review is complete.
- Merging into `main` triggers **GHCR image build & publish** (and automated VPS deployment only after `DEPLOY_ENABLED=true`).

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

# Python AI Engine (installs runtime + pytest)
cd ..\ai-engine
uv venv --python 3.12 .venv
uv pip install --python .venv\Scripts\python.exe -r requirements-dev.txt
.venv\Scripts\python.exe scripts/download_models.py --auraface
```

### Startup (5 Terminals + Optional Ngrok for Mobile Testing)
1. **MongoDB:** `& "C:\Program Files\MongoDB\Server\7.0\bin\mongod.exe" --dbpath "D:\Sidana Studio\local-archive\local-data\mongodb_data" --port 27018 --bind_ip 127.0.0.1`
2. **Python AI Engine:** `cd ai-engine; .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001`
3. **Backend API:** `cd backend; npm run dev`
4. **AI Worker:** `cd backend; npm run worker`
5. **Frontend:** `cd frontend; npm run dev`
6. **Optional mobile HTTPS tunnel:** `ngrok http 3000` (update `frontend/.env.local` `NEXT_PUBLIC_APP_URL` and `backend/.env` `FRONTEND_URL`/`ALLOWED_ORIGINS` locally only; never use tunnel URLs in production).

Parity check (never prints secret values):
```powershell
.\scripts\check_env_parity.ps1
```

### Native Tests
```powershell
cd frontend; npm run lint; npx tsc --noEmit; npm run build
cd ..\backend; node --import ./test/_testEnv.js --test --test-concurrency=1 test/**/*.test.js
cd ..\ai-engine; .venv\Scripts\python.exe -m pytest tests/test_ai_engine.py -v
```

---

## CI/CD Pipeline (GitHub Actions + GHCR)

| Workflow | Trigger | Purpose |
|---|---|---|
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | PRs to `main`, pushes to `feature/**`, `fix/**`, `hotfix/**` | ESLint, `tsc`, Next.js build, Backend tests (ephemeral `mongo:7.0.16`), Python unit tests, Gitleaks, `npm audit`, `pip-audit`, `docker compose config --quiet`, AMD64 Docker builds (no push) + image size report + Trivy scan |
| [`.github/workflows/docker-build.yml`](.github/workflows/docker-build.yml) | Push to `main` / manual dispatch | Builds & publishes 3 private `linux/amd64` images to GHCR with immutable `sha-<commit>` tags + exact `@sha256` digests, runs Trivy, uploads `release-manifest.json` |
| [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) | Successful `docker-build.yml` on `main` / manual dispatch | **Disabled by default (`vars.DEPLOY_ENABLED == 'true'`)**. Serialized SSH deploy (strict host key verification) to `/opt/sidana-studio`, pulls exact digests, updates Compose & Nginx, health-checks all 5 containers, **auto-rolls back** on failure |

### Published Private GHCR Images
- `ghcr.io/garvit0404/sidana-frontend`
- `ghcr.io/garvit0404/sidana-backend` *(shared by both `backend` and `worker`)*
- `ghcr.io/garvit0404/sidana-ai-engine`

All third-party GitHub Actions are pinned to verified full 40-character commit SHAs. CI runs with zero production secrets, zero private photos, and zero licensed `.onnx` model weights (live AuraFace/SCRFD inference tests are explicitly reported as skipped in CI summaries).

---

## GitHub Repository Settings & Required Secrets/Variables

### Branch Protection (`main`)
- Require Pull Request before merging (disallow direct pushes & force pushes).
- Require status checks to pass before merging: `Frontend (Lint, Typecheck, Build)`, `Backend (Automated Tests)`, `Python AI Engine (Unit Tests)`, `Security (Secrets & Dependencies)`, `Docker Verify (frontend)`, `Docker Verify (backend)`, `Docker Verify (ai-engine)`.
- Require branch to be up to date before merging.

### GitHub Environment (`production` only — no staging/dev)
Configure a single `production` environment under **Settings → Environments**. Optionally require manual reviewer approval before deploy.

### Required GitHub Secrets (Names Only)
- `VPS_HOST` — VPS IP or DNS hostname
- `VPS_USER` — least-privilege deploy user (in `docker` group, owns `/opt/sidana-studio` & `/var/lib/sidana/prod/backups`)
- `VPS_SSH_KEY` — private SSH deploy key for `VPS_USER`
- `VPS_KNOWN_HOSTS` — verified SSH host key line (`ssh-keyscan -t ed25519 <host>`)
- `GHCR_PULL_USERNAME` — GitHub username for pulling private GHCR images
- `GHCR_PULL_TOKEN` — classic/fine-grained PAT with **only** `read:packages` scope *(omit if VPS is pre-logged into GHCR via `docker login`)*

### Required GitHub Variables
- `PUBLIC_APP_URL` — canonical HTTPS origin baked into frontend build (e.g. `https://gallery.yourdomain.com`)
- `PRODUCTION_DOMAIN` — hostname substituted into `nginx/nginx.conf` during deploy (e.g. `gallery.yourdomain.com`)
- `ENABLE_MULTIFRAME_SELFIE` — optional (`true` by default)
- `VPS_SSH_PORT` — optional (`22` by default)
- `DEPLOY_ENABLED` — **`false` / unset by default**; set to `true` only after initial VPS setup and blocker clearance

---

## Initial VPS Setup & Deployment Enablement

1. **Create persistent host directories** (UID/GID `1001:1001` matches container non-root users):
   ```bash
   sudo mkdir -p /etc/sidana /opt/sidana-studio/nginx \
     /var/lib/sidana/prod/uploads/{originals,thumbnails,previews,faces,temp,exports} \
     /var/lib/sidana/prod/models/auraface \
     /var/lib/sidana/prod/backups/last-good-release \
     /var/log/sidana/prod \
     /var/www/certbot
   sudo chown -R 1001:1001 /var/lib/sidana/prod/uploads /var/log/sidana/prod
   sudo chmod 700 /var/lib/sidana/prod/uploads /var/log/sidana/prod /var/lib/sidana/prod/backups/last-good-release
   sudo chown -R <deploy-user>:<deploy-user> /opt/sidana-studio /var/lib/sidana/prod/backups
   ```
2. **Create `/etc/sidana/.env.production`** (`chmod 600`) from `.env.production.example` with real HTTPS origins, MongoDB Atlas TLS URI, and unique `openssl rand -hex 64` secrets.
3. **Install verified AI model weights** into `/var/lib/sidana/prod/models/auraface/` (readable by UID `1001`) — **subject to commercial licensing clearance** (see [ai-engine/models/README.md](ai-engine/models/README.md)).
4. **Configure TLS certificates** (Let's Encrypt Certbot into `/etc/letsencrypt/live/<PRODUCTION_DOMAIN>/`) and verify GHCR pull access (`read:packages`).
5. **Validate quietly & launch** (restrict public access via Nginx IP allowlist or Basic Auth during initial hosted testing):
   ```bash
   IMAGE_TAG=sha-<commit> docker compose -f /opt/sidana-studio/docker-compose.prod.yml --env-file /etc/sidana/.env.production config --quiet
   ```
6. **Enable automated CD** by setting `DEPLOY_ENABLED=true` in GitHub Repository/Environment Variables.

---

## Health Checks, Rollback & Persistent Data Protection

- **Health checks:** All 5 containers (`sidana-prod-ai-engine`, `sidana-prod-backend`, `sidana-prod-worker`, `sidana-prod-frontend`, `sidana-prod-nginx`) must report `healthy`; backend `/api/health/live`, frontend `/`, and `nginx -t && nginx -s reload` are verified on every deploy.
- **Automatic rollback:** On any deploy error, `deploy.yml` restores `/var/lib/sidana/prod/backups/last-good-release/{docker-compose.prod.yml.prev,nginx.conf.prev,images.prev}` and restarts the previous known-good images with `--no-build`.
- **Manual rollback:** Re-run `Deploy Production (VPS)` via `workflow_dispatch` with the previous 40-char `release_sha`, or run `docker compose ... up -d --no-build` with the previous `sha-<commit>`.
- **Data protection:** Never run `docker compose down -v` or destructive volume prunes. Back up MongoDB Atlas continuously (PITR/snapshots) and `/var/lib/sidana/prod/uploads` daily to encrypted off-VPS storage (`restic`/`rclone` crypt).

`ecosystem.config.cjs` is retained solely as an optional non-container PM2 fallback.
