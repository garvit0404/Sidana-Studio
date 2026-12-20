# Sidana Studios — Disaster Recovery & Backup Playbook

## 1. System Architecture & Recovery Objectives
- **Platform:** Single DreamHost self-managed VPS (Ubuntu 24.04 LTS, 2 vCPU, 4 GB RAM, 75 GB NVMe SSD)
- **Process Manager:** PM2 (`sidana-frontend`, `sidana-backend` with `WORKER_MODE=external`, `sidana-worker` with `instances: 1`)
- **Database:** MongoDB Atlas (managed replica set)
- **Media Storage:** Private local filesystem (`/var/lib/sidana/prod/uploads`, mode `0700`, blocked in Nginx)
- **Target RPO:** < 24 hours (daily offsite snapshots; shorter if Atlas continuous backup enabled)
- **Target RTO:** < 1 hour

| Component | Storage Location | Backup Strategy | Retention |
|---|---|---|---|
| **MongoDB Document Store** | MongoDB Atlas | Automated Atlas snapshots + daily `mongodump` archive | 7–14 Days (rotating) |
| **Master Photographs** | `/var/lib/sidana/prod/uploads/originals` | Daily encrypted offsite `rsync`/snapshot | Event lifecycle |
| **AI Vector Embeddings** | `PhotoFace` collection in MongoDB | Included in MongoDB backups | Kept with event |
| **Guest Biometrics** | `User.faceEmbedding`, `GuestMatchSession`, `ConsentRecord` | Daily/hourly cleanup + TTL indexes (active copy max 30 days) | Max 30 days active (+ 7–14 day rotating backup window) |
| **Job Queue State** | `Photo.status` in MongoDB | Persistent in MongoDB; recovered automatically by `sidana-worker` | Persistent |

---

## 2. Daily MongoDB Backup Routine

```bash
#!/usr/bin/env bash
set -euo pipefail

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="/var/backups/sidana/mongo"
ARCHIVE_NAME="sidana_mongo_${TIMESTAMP}.gz"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

# Load MONGODB_URI from protected environment file without echoing it
set -a
source /etc/sidana/backend.env
set +a

mongodump --uri="$MONGODB_URI" --archive --gzip > "${BACKUP_DIR}/${ARCHIVE_NAME}"
chmod 600 "${BACKUP_DIR}/${ARCHIVE_NAME}"

# Enforce 14-day backup rotation window (matches privacy policy disclosure)
find "$BACKUP_DIR" -type f -name "sidana_mongo_*.gz" -mtime +14 -delete
```

---

## 3. Database Restoration Procedure

1. **Stop backend and worker via PM2 to avoid concurrent writes:**
   ```bash
   pm2 stop sidana-backend sidana-worker
   ```
2. **Restore MongoDB from verified backup archive (staging first recommended):**
   ```bash
   mongorestore --uri="$MONGODB_URI" --gzip --archive=/var/backups/sidana/mongo/sidana_mongo_LATEST.gz
   ```
3. **Restart services and confirm readiness:**
   ```bash
   pm2 start sidana-backend sidana-worker
   curl -fsS https://gallery.sidanastudios.com/api/health/ready
   ```
4. **Reconcile event counts via authenticated admin UI ("Reconcile DB") or API.**

---

## 4. Private Media Storage Recovery

1. Restore `/var/lib/sidana/prod/uploads` from offsite backup with restrictive permissions:
   ```bash
   rsync -avz /backup/sidana_media/uploads/ /var/lib/sidana/prod/uploads/
   chown -R sidana:sidana /var/lib/sidana/prod/uploads
   chmod 700 /var/lib/sidana/prod/uploads
   ```
2. If any preview/thumbnail is missing while the original exists, trigger retry from the Admin UI (`Retry Failed AI`).

---

## 5. Worker Restart Recovery & Health Monitoring

- **Public Liveness:** `GET /api/health/live` (returns 200 if HTTP process is alive).
- **Public Readiness:** `GET /api/health/ready` (checks MongoDB connection + face model readiness when `WORKER_MODE=embedded`).
- **Admin Diagnostics:** `GET /api/health` (requires authenticated `admin` session; returns memory/queue/model details).
- **Stale Job Recovery:** `sidana-worker` automatically requeues `Photo` records stuck in `processing` for > 10 minutes on startup and periodically.
