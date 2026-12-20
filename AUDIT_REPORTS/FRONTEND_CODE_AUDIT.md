# Sidana Studios — Frontend Code Audit

**Date:** December 20, 2026  
**Stack:** Next.js `16.2.4`, React `19.2.4`, TypeScript `5`, Tailwind CSS `4`, Axios `1.15.2`, Framer Motion `12.38.0`  
**Build Results:** `tsc --noEmit` **PASS (0 errors)** | `next build --webpack` **PASS (13/13 routes)** | `npm run lint` **FAIL (7 errors, 14 warnings)**

---

## 1. Configuration & Build Files

### `frontend/package.json`
- **Unused production dependencies (verified zero imports in `frontend/src/`):**
  - `shadcn-ui` (`^0.9.5`) — legacy CLI tool, should never be in `dependencies`.
  - `sharp` (`^0.35.5`) — unused in `src/` (Next.js bundles its own optional `sharp` under `node_modules/next/node_modules/sharp`).
  - `zod` (`^4.4.1`) — unused, and carries **High DoS CVE (`GHSA-mrhx-c7xc-m3w5`)**.
  - `react-hook-form` (`^7.74.0`), `@hookform/resolvers` (`^5.2.2`), `clsx` (`^2.1.1`), `tailwind-merge` (`^3.5.0`) — zero imports in `src/`.
- **Note:** `babel-plugin-react-compiler: 1.0.0` is enabled via `reactCompiler: true`, contributing to the ~91s webpack compile time and stricter ESLint React Compiler hook errors.

### `frontend/next.config.ts`
- **L10 (Critical with Next 16.2.4):** `dangerouslyAllowSVG: true` + `formats: ['image/avif', 'image/webp']` (L6) directly expose the app to **Next.js unauthenticated RCE advisories** (`GHSA-2464-fhr4-w9xw` for SVG, `GHSA-2xp9-vwfh-vxw4` for AVIF) until Next.js is upgraded past `16.4.4`.
- **L13–36 (Medium):** `remotePatterns` retains development/tunnel hosts (`localhost`, `127.0.0.1`, `**.trycloudflare.com`) in production config.
- **L40–62 (Medium):** Missing `Content-Security-Policy` header and `Strict-Transport-Security` (should be set in Nginx or Next.js).

### `frontend/src/lib/api.ts`
- **L12 (Medium):** Hardcodes fallback `'http://localhost:5000/api'` when `NEXT_PUBLIC_API_URL` is absent on HTTP.
- **L8 (Low):** Uses `window.location.hostname.includes('localhost')` instead of exact `=== 'localhost'`.
- **L15–18 (Medium):** No `timeout` configured on the Axios instance (hung backend requests stall UI indefinitely).

### `frontend/public/sw.js`
- **L40–66 (Critical Security/Privacy):** Only skips caching `/api/media/`, `/uploads/`, `/api/`, and paths containing `biometric`, `selfie`, `download`, or `grant`. **Does NOT exclude `/invite/[code]?token=...`, `/dashboard`, `/admin`, or `/access-photos`.** GET navigations to private invitation URLs containing high-entropy tokens are persisted in `CacheStorage`!

### `frontend/public/manifest.json`
- **L7–8 (Low):** Brand mismatch — `background_color: "#090A0C"` and `theme_color: "#C5A880"` (dark/gold theme) instead of `#FAF7F2` / `#B95F2C`.

### `frontend/src/app/globals.css`
- **L59–63 (Medium):** `overflow-x: hidden; max-width: 100vw;` on both `html` and `body` can interfere with `position: sticky` (e.g., `/dashboard` and `/admin` headers/sidebars) and mask genuine horizontal overflow.
- **Missing (Low):** No `@media (prefers-reduced-motion: reduce)` rule for marquee and spin animations.

### `frontend/src/app/layout.tsx`
- **L47 (Low):** Wraps `{children}` in `<main>`, while **every single page** also renders `<main>` → **nested `<main>` elements on 10/11 routes** (invalid HTML landmark hierarchy; confirmed in Chromium DOM).
- **Missing (High UX):** No global `<Toaster />` mounted (needed by `AIExperience.tsx` on `/`).

### Unused Public Assets (2.51 MB+ dead weight)
- `frontend/public/images/hero-1.png` (517.4 KB), `hero-2.png` (765.8 KB), `hero-3.png` (517.4 KB), `hero-4.png` (765.8 KB) — **zero references in `src/`**.
- `frontend/public/file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` — default Next.js boilerplate SVGs, unused.

---

## 2. File-by-File Findings: Components

| File | Severity | Line(s) | Finding & Recommended Fix |
|---|---|---|---|
| `src/components/PWAProvider.tsx` | **High** | 29, 72–85 | `setIsOffline(!navigator.onLine)` synchronously in `useEffect` fails ESLint (`react-hooks/set-state-in-effect`). Install banner has **no Dismiss/Close button** and overlaps mobile CTAs/filters (verified in screenshots). Uses undefined classes (`luxury-shadow`, `text-foreground-muted`, `hover:bg-accent-muted`). Line 39 leaks `appinstalled` listener (no cleanup). |
| `src/components/CustomCursor.tsx` | **Medium** | 5–57 | Renders stuck orange dot/ring at `(0,0)` on touch devices and desktop initial load (confirmed in screenshots). Calls `setState` on every `mousemove`, triggering continuous React re-renders. Restrict to `@media (pointer: fine)` and use `transform` via ref. |
| `src/components/AIExperience.tsx` | **High** | 79, 89, 178–206 | Calls `toast.success`/`toast.error` with **no `<Toaster />` on `/`**, so notifications never appear. `setTimeout` redirect not cleared on unmount. Labels missing `htmlFor`/`id` (`unlabeledInputs=2`). PIN input is `type="text"` (`maxLength={12}`) without show/hide toggle. |
| `src/components/Footer.tsx` | **Medium** | 62–96, 166–178 | Generic social URLs (`https://instagram.com`, etc.) and placeholder contact details (`+91 98765 43210`, `hello@sidanastudios.com`). Social icon buttons are `32×32px` (below recommended 44×44 touch target on mobile). |
| `src/components/Navbar.tsx` | **Low** | 24, 92–100 | Scroll listener missing `{ passive: true }`. Mobile drawer lacks `aria-expanded`, `Escape` key handling, and body scroll lock. |
| `src/components/HeroSection.tsx` | **Low** | 70–125 | Images (`hero-bride.webp`, `hero-couple.webp`, `hero-arch.webp`, `hero-mandap.webp`) depict Western white-dress weddings despite Indian-wedding `alt` text (`"Traditional Indian bride in royal lehenga"`). |
| `src/components/MarqueeStrip.tsx` | **Low** | 34–78 | Continuous animations do not respect `prefers-reduced-motion` and do not pause on hover/focus. |
| `src/components/Testimonials.tsx` | **Low** | 83–87 | Pagination dots are non-interactive static `<span>` elements. Quotes should be verified as owner-approved before launch. |
| `src/components/LegacyStats.tsx` | **Low** | 5–24 | Reference legacy metrics (`55+`, `10,000+`, `50,000+`) still need owner confirmation prior to publication. |
| `src/components/ServicesGrid.tsx` | **Low** | 45–103 | Clean server-compatible component; no defects found. |

---

## 3. File-by-File Findings: Pages

### `frontend/src/app/page.tsx`
- **L1 (Low):** Marked `'use client'` unnecessarily (prevents homepage shell from being a React Server Component).

### `frontend/src/app/access-photos/page.tsx`
- **L4 (Low — ESLint Warning):** Unused import `Link`.
- **L25–32 (Medium):** Auto-redirects ANY authenticated user (including `role: 'admin'`) to `/dashboard` instead of checking role.
- **L88–90 (Low):** `setTimeout` redirect not cleaned up on unmount.
- **L159 (Low):** Placeholder shows `e.g. 123456`.
- **L137–180 (Low):** Labels lack `htmlFor`/`id` (`unlabeledInputs=3`).

### `frontend/src/app/invite/[code]/page.tsx`
- **L6 (Low — ESLint Warning):** Unused import `Lock`.
- **L45–46 (Medium):** Interpolates `tokenParam` and `codeParam` into query string without `encodeURIComponent()`.
- **L75 (High — ESLint Error):** Synchronous `setLoading(false)` inside `useEffect` fails `react-hooks/set-state-in-effect`.
- **L108–110 (Low):** `setTimeout` redirect not cleared on unmount.

### `frontend/src/app/dashboard/page.tsx`
- **L253 (Critical — Biometric Consent):** Hardcodes `formData.append('consentGiven', 'true')` without an unchecked affirmative opt-in checkbox!
- **L29–30 (High):** `resolveMediaUrl` replaces `http://localhost:5000` with `/api`, corrupting any URL that already includes `/api/media/...` into `/api/api/media/...`.
- **L181 (High — ESLint Error):** `fetchMyPhotos()` called in `useEffect` fails `react-hooks/set-state-in-effect`.
- **L170–177 (High UX):** Unauthenticated visitors to `/dashboard` are shown the **Facial Verification selfie capture UI** instead of redirecting to `/access-photos`!
- **L231, 241, 323 (Medium — Memory Leak):** `URL.createObjectURL` never revoked with `URL.revokeObjectURL`.
- **L198–218 (Medium):** No `cameraStream` cleanup on unmount (camera stays active if user navigates away).
- **L389 (Medium):** Uses undefined CSS class `mirror` instead of `-scale-x-100`.
- **L437 (Low):** `accept="image/*"` allows HEIC/GIF/SVG which backend rejects; restrict to `image/jpeg,image/png,image/webp`.
- **L617, 635 (Medium UX):** "Update My Portrait / Re-scan Portrait" sets `hasFace(false)` locally with no Cancel button to return to the gallery.
- **L695, 755 (Medium):** Fallback download URL `/api/user/download/${photo.id}` omits `?eventId=${photo.eventId}`.
- **L733–783 (Low UX):** Lightbox lacks keyboard (`Escape`/arrows) and mobile prev/next navigation.
- **L20 (Low — ESLint Warning):** Unused import `ChevronDown`.
- **L274 (Medium):** Redeem invite form lacks PIN input (matches vulnerable backend omission).
- **L340–480 (Medium UX):** No Logout button visible on Step 1 (Biometric Enrollment screen).
- **L654 (Medium):** `favorites` are ephemeral React state, lost on reload.

### `frontend/src/app/admin/page.tsx` (1,409 lines — needs modularization)
- **L138 (High):** `useState(true)` for `isAdminLoggedIn` flashes the full Admin Dashboard to unauthenticated visitors before the 401 arrives (confirmed in `admin_laptop_1280x720.png`).
- **L285–289 (High):** Polls `GET /api/admin/events` every 6 seconds **even when logged out**, flooding logs with 401s.
- **L459–496 (High — Race Condition):** Upload queue controller `useEffect` triggers `uploadSingleFile` asynchronously while depending on `uploadQueue` (also missing `uploadSingleFile` in deps — ESLint warning). Rapid state transitions can launch **duplicate uploads** for the same file.
- **L301–375 (High):** Pause/resume resets item status to `'pending'` and calls `POST /uploads/initiate` again — **never calls `GET /uploads/:uploadId/status`**! Resumable uploads do not actually resume from the frontend.
- **L336–344 (Medium):** No client-side SHA-256 pre-hashing, wasting bandwidth on duplicate uploads.
- **L480 (High Perf for 3k–4k photos):** `setUploadQueue(prev => prev.map(...))` clones up to 4,000 objects on every single 5 MB chunk (4,000–12,000 clones) and `bytesUploadedWindowRef` grows unboundedly.
- **L255, 295, 367, 466 (High — 4 ESLint Errors):** `react-hooks/refs`, two `react-hooks/set-state-in-effect`, and `prefer-const`.
- **L214, 226 (Medium UX):** Uses `window.prompt` / `window.confirm` for Change PIN / Regenerate Link; changed PIN shown only in transient toast.
- **L1219 (High Security/UX):** Existing-invitations table "Copy Link" copies `${origin}/invite/${inv.code}` **without `?token=...`**.
- **L1255 (Medium):** Enrolled Guests displays internal synthetic `m.user?.phone` (`guest_<invId>_<hex>`) instead of `m.user?.name`; no Revoke Membership button despite backend endpoint existing.
- **L1044 (Medium):** Failed Items modal renders server absolute path `photo.originalPath`.
- **Missing (Medium):** No Admin Logout button, no Archive Event button, no PIN/Expiry/Alphanumeric fields in Create Invitation form.
- **L10, 25, 29, 133, 242, 257, 525 (Low — ESLint Warnings):** Unused imports/vars.
- **L316 (Low):** Deprecated `Math.random().toString(36).substr(2, 5)`.

### `frontend/src/app/contact/page.tsx`
- **L21–25 (High — Misleading/Fake Feature):** `handleSubmit` only calls `setSubmitted(true)` (`// Simulate inquiry submission with feedback`) and discards the user's message with no API call!
- **L137–232 (Low):** 7 inputs lack `htmlFor`/`id` (`unlabeledInputs=7`).

### `frontend/src/app/about/page.tsx`
- **L188 (Low):** Footer links to `/about#faqs`, but the FAQ section has **no `id="faqs"`** attribute. Accordion buttons lack `aria-expanded`.

### `frontend/src/app/gallery/page.tsx`
- **L7 (Low — ESLint Warning):** Unused import `Download`. Lightbox lacks focus trap / body scroll lock.

### `frontend/src/app/services/page.tsx`
- **L118 (Low):** `lg:flex-row-reverse` applied to a CSS grid container (no-op; `lg:order-*` handles alternation).

### `frontend/src/app/privacy-policy/page.tsx`
- **L5 (Low — ESLint Warnings):** Unused imports `ShieldCheck`, `Key`.
- **L60–75 (Medium):** Claims "scheduled cleanup workers permanently purge all vectors" and "original master downloads require cryptographic authorization grants" — neither is actually wired in backend runtime! Missing disclosure of backup snapshot retention window (contrary to prior audit report claim).
- **Runtime note:** Headless Chromium recorded `EXCEPTION: Uncaught` on `/privacy-policy` during automated audit (exact stack not captured by CDP text field; needs DevTools manual check).

### `frontend/src/app/terms/page.tsx`
- Clean static legal template (requires studio legal review before production).

---

## 4. Verification Results Summary

| Check | Command | Exit Code | Result |
|---|---|---|---|
| TypeScript | `npx tsc --noEmit` | `0` | **0 errors** |
| ESLint | `npm run lint` | `1` | **7 errors, 14 warnings** |
| Production Build | `npm run build` | `0` | **13/13 routes compiled** (91s webpack, 11.2s TS) |
| Dependency Audit (all) | `npm audit --json` | `1` | **23 vulnerabilities** (2 critical, 11 high, 9 moderate, 1 low) |
| Dependency Audit (prod) | `npm audit --omit=dev --json` | `1` | **10 vulnerabilities** (1 critical, 8 high, 1 moderate) |
