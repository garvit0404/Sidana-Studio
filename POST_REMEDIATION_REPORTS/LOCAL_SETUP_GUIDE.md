# Sidana Studios — Local Setup Guide (Windows PowerShell)

**Date:** December 20, 2026  
**Prerequisites:** Node.js LTS / `v24.13.0` (`npm 11.3.0`), MongoDB Community `7.0` (`mongod.exe`) running locally. No Docker, Redis, or Python required.

---

## 1. Install Dependencies

```powershell
cd "D:\Sidana Studio\backend"
npm ci

cd "D:\Sidana Studio\frontend"
npm ci
```

---

## 2. Configure Isolated Local Environment Variables

Create `D:\Sidana Studio\backend\.env` (copy from `backend/.env.example`) with fresh local secrets (minimum 32 chars each; `ADMIN_SECRET_KEY` minimum 16 chars in dev, 24 chars in prod):

```powershell
Copy-Item "D:\Sidana Studio\backend\.env.example" "D:\Sidana Studio\backend\.env"
# Generate unique secrets in PowerShell:
node -e "const c=require('crypto'); ['JWT_SECRET','COOKIE_SECRET','CSRF_SECRET','DOWNLOAD_SECRET','PIN_SECRET'].forEach(k=>console.log(k+'='+c.randomBytes(48).toString('hex'))); console.log('ADMIN_SECRET_KEY='+c.randomBytes(24).toString('base64url'));"
```

Set `NODE_ENV=development`, `HOST=127.0.0.1`, `PORT=5000`, `FRONTEND_URL=http://localhost:3000`, `WORKER_MODE=external`, and `MONGODB_URI=mongodb://127.0.0.1:27018/sidana-test` (or your local MongoDB URI).

Create `D:\Sidana Studio\frontend\.env.local`:

```powershell
@"
NEXT_PUBLIC_API_URL=http://localhost:5000/api
NEXT_PUBLIC_APP_NAME="Sidana Studios"
NEXT_PUBLIC_APP_URL=http://localhost:3000
"@ | Set-Content "D:\Sidana Studio\frontend\.env.local"
```

> **Note:** Always use matching hostname (`localhost` for both frontend & API, OR `127.0.0.1` for both) so HttpOnly cookies remain same-site!

---

## 3. Start Local MongoDB (Isolated Test DB)

```powershell
& "C:\Program Files\MongoDB\Server\7.0\bin\mongod.exe" --dbpath "D:\Sidana Studio\mongodb_data" --port 27018 --bind_ip 127.0.0.1
```

---

## 4. Seed a Pre-Provisioned Admin Account (Required!)

`adminLogin` no longer auto-promotes arbitrary phone numbers. Seed your admin account once:

```powershell
cd "D:\Sidana Studio\backend"
$env:ADMIN_PHONE="+919999988888"
$env:ADMIN_NAME="Local Studio Admin"
npm run admin:create
```

---

## 5. Run Backend API, AI Worker, and Frontend (3 PowerShell Windows)

**Window 1 — Backend API (`http://127.0.0.1:5000`):**
```powershell
cd "D:\Sidana Studio\backend"
npm run dev
```

**Window 2 — Dedicated AI Indexing Worker:**
```powershell
cd "D:\Sidana Studio\backend"
npm run worker
```

**Window 3 — Frontend (`http://localhost:3000`):**
```powershell
cd "D:\Sidana Studio\frontend"
npm run dev
```

---

## 6. Local Verification Commands

```powershell
# Backend full test suite (120/120 passing)
cd "D:\Sidana Studio\backend"
$env:NODE_ENV="test"
$env:TEST_MONGO_URI="mongodb://127.0.0.1:27018/sidana-test"
# (Ensure JWT_SECRET, COOKIE_SECRET, CSRF_SECRET, DOWNLOAD_SECRET, PIN_SECRET, ADMIN_SECRET_KEY are set)
npm test

# Face pipeline local diagnostic benchmark
npm run benchmark

# Frontend lint, typecheck, and production build
cd "D:\Sidana Studio\frontend"
npm run lint
npx tsc --noEmit
npm run build
```

---

## 7. Quick Troubleshooting

- **CSP blocks API requests after `next build` + `next start`:** Build with `NEXT_PUBLIC_API_URL` set (e.g., `http://localhost:5000/api`) so Next.js emits the matching `connect-src` / `img-src` origin. Behind Nginx in production, use same-origin `/api`.
- **Admin login says `Invalid admin credentials`:** Verify you seeded an admin via `npm run admin:create` and matched `ADMIN_SECRET_KEY`.
- **`mongodb://127.0.0.1:27018` refused:** Ensure `mongod.exe` is running in its terminal window.
