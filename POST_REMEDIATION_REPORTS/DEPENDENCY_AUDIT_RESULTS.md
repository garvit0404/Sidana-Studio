# Sidana Studios — Dependency Audit Results

**Date:** December 20, 2026  
**Policy:** Zero blind `npm audit fix --force` usage; reproducible lockfiles preserved; compatible patched upgrades only.

---

## 1. Before vs. After Production Vulnerability Counts (`npm audit --omit=dev`)

| Application | Baseline Audit | Post-Remediation Audit | Critical | High | Moderate | Low |
|---|---:|---:|---:|---:|---:|---:|
| **Frontend** | 10 prod (1C / 8H / 1M) | **`0`** | **0** | **0** | **0** | **0** |
| **Backend** | 18 prod (4C / 6H / 8M) | **`3`** | **0** | **0** | **3** | **0** |

---

## 2. Upgraded & Removed Packages

### Frontend (`frontend/package.json`)
- **Upgraded:** `next` (`16.2.4` -> `16.5.3`), `axios` -> `1.22.0`, dev `eslint-config-next` -> `16.5.3`.
- **Removed (verified unused):** `shadcn-ui`, `sharp`, `zod`, `react-hook-form`, `@hookform/resolvers`, `clsx`, `tailwind-merge`.
- **Safe `npm audit fix`:** Applied cleanly with no breaking major jumps.
- **Final `npm audit --omit=dev`:** `{"info":0,"low":0,"moderate":0,"high":0,"critical":0,"total":0}` (exit 0).

### Backend (`backend/package.json`)
- **Upgraded:** `mongoose` -> `9.13.6`, `express` -> `5.3.0`, `express-rate-limit` -> `8.7.6`, `multer` -> `2.5.0`, `sharp` -> `0.35.6`, `archiver` -> `8.0.0`.
- **Safe `npm audit fix`:** Applied cleanly with no breaking major jumps.
- **Breaking ESM Change Handled:** `archiver@8.0.0` exposes named export `ZipArchive` (fixed in `downloadController.js` and verified in automated tests).
- **Final `npm audit --omit=dev`:** `{"info":0,"low":0,"moderate":3,"high":0,"critical":0,"total":3}` (exit 0).

---

## 3. Residual Backend Moderate Advisories (3)

- **Packages reported:** `archiver`, `readdir-glob`, `minimatch` (transitive via `archiver@8.0.0 -> readdir-glob@3.0.0 -> minimatch`).
- **Risk Assessment:** ReDoS risk applies only when untrusted user input is passed as a glob pattern. `downloadController.js` **never** calls `archive.glob()` — it only appends validated individual file paths via `archive.file(fullPath, { name })`.
- **Action:** Track upstream `archiver` / `readdir-glob` release; do not force downgrade.

---

## 4. Non-Fatal Runtime Warning

- `express-rate-limit@8.7.6` emits `[WRN_ERL_DEPRECATED_DEFAULT_EXPORT]` recommending named import `{ rateLimit }`. Safe follow-up cleanup prior to a future major bump.
