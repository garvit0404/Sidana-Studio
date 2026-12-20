# Sidana Studios — Disaster Recovery & Backup Playbook

## 1. System Components & Recovery RPO/RTO
- **Target RPO (Recovery Point Objective):** < 1 hour
- **Target RTO (Recovery Time Objective):** < 30 minutes

| Component | Storage Location | Backup Strategy | Retention |
|---|---|---|---|
| **MongoDB Document Store** | Docker volume `mongo_data` / Atlas | Hourly automated snapshots + `mongodump` archive | 30 Days |
| **Master 4K Photographs** | `uploads/originals/` or AWS S3 | Cross-region S3 replication / Daily rsync snapshot | Permanent (Event Lifecycle) |
| **AI Vector Embeddings** | `PhotoFace` MongoDB Collection | Included in MongoDB dumps | Kept with Event |
| **Guest Biometrics** | `User.faceEmbedding`, `ConsentRecord` | Covered by 30-day strict retention auto-purge | Max 30 Days |
| **Job Queue State** | `redis_data` volume | Redis AOF (`appendonly yes`) + RDB snapshots | Ephemeral / Active jobs |

---

## 2. Automated MongoDB Backup Routine

### Daily Backup Script (`scripts/backup_mongo.sh`)
```bash
#!/bin/bash
set -e

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="/var/backups/sidana/mongo"
ARCHIVE_NAME="sidana_mongo_$TIMESTAMP.gz"

mkdir -p "$BACKUP_DIR"

echo "[$(date)] Starting MongoDB compressed backup..."
docker exec sidana-mongo-1 mongodump \
  --username "$MONGO_ROOT_USER" \
  --password "$MONGO_ROOT_PASSWORD" \
  --authenticationDatabase admin \
  --db sidana_prod \
  --archive | gzip > "$BACKUP_DIR/$ARCHIVE_NAME"

echo "[$(date)] Backup completed: $BACKUP_DIR/$ARCHIVE_NAME"

# Prune archives older than 30 days
find "$BACKUP_DIR" -type f -name "sidana_mongo_*.gz" -mtime +30 -delete
```

---

## 3. Database Restoration Procedure

In the event of database corruption or hardware failure:

1. **Stop active ingestion workers to prevent race conditions:**
   ```bash
   docker-compose stop backend-api photo-worker
   ```
2. **Restore MongoDB from the latest verified archive:**
   ```bash
   gunzip -c /var/backups/sidana/mongo/sidana_mongo_LATEST.gz | \
     docker exec -i sidana-mongo-1 mongorestore \
       --username "$MONGO_ROOT_USER" \
       --password "$MONGO_ROOT_PASSWORD" \
       --authenticationDatabase admin \
       --nsInclude="sidana_prod.*" \
       --archive
   ```
3. **Restart API & Worker services:**
   ```bash
   docker-compose start backend-api photo-worker
   ```
4. **Trigger database counter reconciliation across all active events:**
   ```bash
   # Execute self-healing reconciliation via admin API or maintenance CLI
   node backend/scripts/reconcile_all_events.js
   ```

---

## 4. Media Storage Recovery (Originals & Previews)

- **Local Storage Mode:**
  If the local host filesystem suffers a disk failure, restore `/app/uploads` from the offsite backup snapshot:
  ```bash
  rsync -avz /backup/sidana_media/uploads/ ./backend/uploads/
  ```
- **Preview / Thumbnail Re-generation:**
  Because original master files are preserved unmodified, any missing preview or thumbnail can be regenerated on-demand by triggering the retry endpoint:
  ```bash
  POST /api/admin/events/:eventId/retry-failed
  ```

---

## 5. Health Check Monitoring & Alarms

- **API Health Endpoint:** `https://gallery.sidanastudios.com/api/health`
  - Monitors MongoDB readyState (`connected`), Redis connection state, memory heap/RSS, and system uptime.
- **Alert Triggers:**
  - HTTP 500 response on `/api/health` for > 2 consecutive checks.
  - Memory RSS exceeding 1.5GB on worker containers.
  - BullMQ dead-letter failure queue exceeding 10 items.
