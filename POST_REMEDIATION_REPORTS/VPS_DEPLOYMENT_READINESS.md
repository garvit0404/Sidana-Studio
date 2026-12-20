# Sidana Studios — VPS Deployment Readiness (Not Executed)

**Target:** DreamHost Self-Managed VPS — Ubuntu 24.04 LTS, 2 vCPU, 4 GB RAM, 75 GB NVMe SSD  
**Stack:** Nginx (TLS + same-origin reverse proxy) + PM2 + Next.js 16.5.3 + Express 5.3.0 + standalone Worker + MongoDB Atlas + private local filesystem.  
**Status:** Configuration files **prepared**, **NOT deployed**.

---

## 1. Prepared Deployment Artifacts

| Artifact | Purpose |
|---|---|
| `ecosystem.config.cjs` | PM2 definitions: `sidana-frontend` (`<=512M`), `sidana-backend` (`<=768M`, `WORKER_MODE=external`), `sidana-worker` (`<=1536M`, `instances: 1`). Loopback binds only (`127.0.0.1`). |
| `nginx/nginx.conf` | HTTPS (`http2 on;`), Let's Encrypt paths, `server_tokens off;`, security headers, `/uploads` & `/logs` return `403`, route-specific `client_max_body_size` (`12M` chunk / `60M` batch / `12M` selfie / `2M` default), `proxy_request_buffering off;`, immutable `/_next/static/`, loopback upstreams (`127.0.0.1:5000` & `127.0.0.1:3000`). |
| `backend/.env.example` & `backend/.env.staging.example` | Separate staging and production env templates (no real secrets). |
| `docs/DISASTER_RECOVERY.md` | PM2 + MongoDB Atlas + private local storage backup/restore playbook (Docker/Redis references removed). |

---

## 2. Ubuntu 24.04 Prerequisites (When Ready to Provision)

1. Dedicated non-root service user (`sidana`) with isolated directories:
   - `/var/lib/sidana/{staging,prod}/uploads/{originals,thumbnails,previews,faces,temp}` (`chmod 700`)
   - `/var/log/sidana/{staging,prod}` (`chmod 700`)
   - `/etc/sidana/{staging,prod}.env` (`chmod 600`)
2. System build libraries for `canvas@3.2.3` and `sharp@0.35.6` (`build-essential libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev pkg-config`).
3. Node.js LTS installed via official NodeSource or `nvm`; verify `npm ci` compiles `canvas` and `sharp` cleanly on Ubuntu 24.04.
4. `nginx`, `certbot`, `python3-certbot-nginx`, `ufw` (allow ONLY `22`, `80`, `443` — never `3000`, `5000`, `5001`, or `27017`), `pm2`, `mongodump`/`mongorestore` (`mongodb-database-tools`).

---

## 3. Staging-First Rollout Sequence (Not Executed)

1. Provision staging DB (`sidana_staging`) with its own least-privilege MongoDB Atlas user.
2. Generate unique 64-byte hex secrets for staging; seed staging admin via `npm run admin:create`.
3. Build frontend (`NEXT_PUBLIC_API_URL=/api npm run build`), run `nginx -t`, reload Nginx, start PM2 (`pm2 start ecosystem.config.cjs --env staging`).
4. Verify `GET /api/health/live`, `GET /api/health/ready`, admin login, upload resume, face indexing (worker RSS/CPU), guest invite+PIN, consent opt-in, downloads, and revocation.
5. Run **rollback test** (`pm2 reload` previous release tag) and **backup restore test** on staging.

---

## 4. Known Deployment Risks / Unverified Items

- Real Ubuntu 24.04 memory headroom with 3,000–4,000 wedding photos (monitor `sidana-worker` RSS carefully; swap file `2 GB` recommended as safety net).
- Disk space planning: 4,000 photos × ~8–15 MB original + previews ≈ **35–65 GB** on a **75 GB NVMe SSD**! Monitor disk usage strictly and archive/offload completed events promptly.
- `nginx.conf` must be validated on the server with `nginx -t` after updating `server_name` and Certbot paths.
