# Sidana Studios — Test Execution Log (Sanitized)

**Date:** December 20, 2026  
**Local Environment:** Windows, Node.js `v24.13.0`, npm `11.3.0`, MongoDB `7.0.14` (`127.0.0.1:27018/sidana-test`), Chromium `1234`  
**No real credentials, customer photos, or production databases were touched.**

---

## 1. Executed Commands & Results Summary

| # | Command | Exit Code | Duration | Summary |
|---|---|---|---|---|
| 1 | `node -v; npm -v` | `0` | <1s | `v24.13.0` / `11.3.0` |
| 2 | Backend syntax check (`node --check` on 43 JS files) | `0` | ~2s | **43 checked, 0 syntax errors** |
| 3 | `cd frontend && npx tsc --noEmit` | `0` | 52s | **0 TypeScript errors** |
| 4 | `cd frontend && npm run lint` | **`1`** | 2m40s | **FAIL: 7 errors, 14 warnings** |
| 5 | `cd frontend && npm run build` | `0` | 3m06s | **PASS: 13/13 routes compiled** (webpack 91s, TS 11.2s, SSG 1.07s) |
| 6 | `cd backend && npm audit --json` | **`1`** | 12s | **19 vulns** (4 critical, 6 high, 9 moderate) |
| 7 | `cd backend && npm audit --omit=dev --json` | **`1`** | ~5s | **18 prod vulns** (4 critical, 6 high, 8 moderate) |
| 8 | `cd frontend && npm audit --json` | **`1`** | 1m24s | **23 vulns** (2 critical, 11 high, 9 moderate, 1 low) |
| 9 | `cd frontend && npm audit --omit=dev --json` | **`1`** | ~5s | **10 prod vulns** (1 critical, 8 high, 1 moderate) |
| 10 | `cd backend && npm test` (against isolated `mongod` on `27018`) | `0` | 3m31s | **102/102 tests passed** (`97` scenarios + `5` suite blocks; `208.22s`) |
| 11 | Live check: `envValidator.js` `argv` `'test'` bypass | `0` | <1s | **Reproduced:** `NODE_ENV=test`, hardcoded key activated |
| 12 | Live check: `faceService.detectFaces` on blank solid-color JPEGs | `0` | 40s | **Reproduced:** `SOLID_PEACH_FACES: 1 (conf: 0.749)`, `SOLID_BEIGE_800_FACES: 0` |
| 13 | Headless Chromium CDP audit (11 viewports × 11 routes) | `0` | 1m13s | **121 checks:** 0 overflows, 0 broken imgs, 1 console exception (`/privacy-policy`), nested `<main>`, stuck cursor dot, undismissable PWA banner, 6–7 small mobile touch targets |
| 14 | Static repo audit (assets, deps, call sites, log PII counts, env vars) | `0` | ~2s | Confirmed unused `hero-1..4.png`, 7 unused frontend deps, 0 callers for cleanup/grant/getFilePath hooks, unmasked phones in logs |

---

## 2. Notable Sanitized Raw Outputs

### A. Backend `npm test` (Tail Summary)
```text
> backend@1.0.0 test
> node --test --test-concurrency=1 test/**/*.test.js
...
info: Successfully processed photo 6b27ceef22bb38b3b9e501a3 (Indexed 1 faces)
...
error: Job photo:6b27cf6b764709a70ea1a508 failed on attempt 3: Client must be connected before running operations
...
ℹ tests 102
ℹ suites 0
ℹ pass 102
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 208221.2258
```

### B. Frontend `npm run lint` (7 Errors)
- `src/app/admin/page.tsx:255` — `react-hooks/refs` (updating ref during render)
- `src/app/admin/page.tsx:295` — `react-hooks/set-state-in-effect`
- `src/app/admin/page.tsx:367` — `prefer-const` (`receivedChunks`)
- `src/app/admin/page.tsx:466` — `react-hooks/set-state-in-effect`
- `src/app/dashboard/page.tsx:181` — `react-hooks/set-state-in-effect`
- `src/app/invite/[code]/page.tsx:75` — `react-hooks/set-state-in-effect`
- `src/components/PWAProvider.tsx:29` — `react-hooks/set-state-in-effect`
- Plus 14 warnings (unused imports/vars, `react-hooks/exhaustive-deps`).

### C. Frontend `npm run build`
```text
▲ Next.js 16.2.4 (webpack)
✓ Compiled successfully in 91s
  Running TypeScript ...
  Finished TypeScript in 11.2s ...
✓ Generating static pages using 7 workers (13/13) in 1068ms
Route (app): /, /_not-found, /about, /access-photos, /admin, /contact,
             /dashboard, /gallery, /invite/[code] (ƒ), /privacy-policy, /services, /terms
```

### D. Live Security & AI Reproduction Checks
```text
# envValidator bypass (env values NOT printed):
BYPASS_REPRODUCED NODE_ENV=test ADMIN_SECRET_KEY_LEN=24 IS_HARDCODED=true

# Solid-color false-positive face detection:
SOLID_PEACH_FACES: 1 [ { conf: 0.749, box: { x: 9, y: 0, width: 90, height: 98 } } ]
SOLID_BEIGE_800_FACES: 0 []
```

### E. Log File Sensitive Data Counts (Values NOT Printed)
```text
Sidana Studio/combined.log         size=651.6KB  unmaskedPhones=4   maskedPhones=0  jwts=0  absPaths=40
Sidana Studio/error.log            size=613.8KB  unmaskedPhones=0   maskedPhones=0  jwts=0  absPaths=17
backend/combined.log               size=234.6KB  unmaskedPhones=24  maskedPhones=2  jwts=0  absPaths=107
backend/error.log                  size=45.7KB   unmaskedPhones=0   maskedPhones=0  jwts=0  absPaths=32
```

### F. Headless Chromium Responsive Output
```text
Audited / | mainCount=2 | brokenImgs=0 | consoleErr=0 | overflowVps=none | smallTargets@320x568=6
Audited /gallery | mainCount=2 | brokenImgs=0 | consoleErr=0 | overflowVps=none | smallTargets@320x568=7
Audited /services | mainCount=2 | brokenImgs=0 | consoleErr=0 | overflowVps=none | smallTargets@320x568=7
Audited /about | mainCount=2 | brokenImgs=0 | consoleErr=0 | overflowVps=none | smallTargets@320x568=7
Audited /contact | mainCount=2 | brokenImgs=0 | consoleErr=0 | overflowVps=none | smallTargets@320x568=7
Audited /access-photos | mainCount=2 | brokenImgs=0 | consoleErr=0 | overflowVps=none | smallTargets@320x568=7
Audited /invite/DEMO-CODE | mainCount=2 | brokenImgs=0 | consoleErr=0 | overflowVps=none | smallTargets@320x568=0
Audited /dashboard | mainCount=2 | brokenImgs=0 | consoleErr=0 | overflowVps=none | smallTargets@320x568=0
Audited /admin | mainCount=1 | brokenImgs=0 | consoleErr=0 | overflowVps=none | smallTargets@320x568=0
Audited /privacy-policy | mainCount=2 | brokenImgs=0 | consoleErr=1 | overflowVps=none | smallTargets@320x568=7
Audited /terms | mainCount=2 | brokenImgs=0 | consoleErr=0 | overflowVps=none | smallTargets@320x568=7
```

---

## 3. Testing Limitations
- **No physical iOS/Android devices** tested (camera stream, Safari address bar, soft keyboard).
- **No real human wedding photography** dataset used for face-recognition TPR/FPR validation.
- **No Ubuntu 24.04 DreamHost VPS** benchmark (native `canvas`/`sharp` build, 2 vCPU throughput, MongoDB Atlas TLS/latency, Nginx proxy cookies/CSRF).
- **Frontend browser audit ran with backend stopped** (unauthenticated states verified visually; authenticated gallery & admin upload UI interactions were audited by source inspection and backend API tests rather than browser click-through).
- **No destructive tests** were executed; temporary `next start` and `mongod` daemons were stopped cleanly after testing.
