# Sidana Studios — Responsive Design & Browser UI/UX Audit

**Date:** December 20, 2026  
**Testing Method:** **Automated Headless Chromium (`chromium-1234`) via Chrome DevTools Protocol (CDP)** driving the **production Next.js build (`next start -p 3000 -H 127.0.0.1`)** across **11 viewports × 11 routes = 121 rendered viewport checks** + visual screenshot inspection.  
**Note:** Physical iOS/Android hardware devices (Safari iOS dynamic address bar, live front camera hardware, notch/safe-area insets) were **NOT tested** in this environment.

---

## 1. Viewport Matrix Results (All 11 Routes)

| Device Category | Viewport | Horizontal Overflow | Broken Images | Nested `<main>` | Stuck Cursor Dot | Small Touch Targets (`<36×36`) |
|---|---|---|---|---|---|---|
| Small mobile | `320 × 568` | None (0/11) | 0 | 10/11 (`main=2`) | **Yes (11/11)** | **6–7 on 8 routes** |
| Android mobile | `360 × 800` | None (0/11) | 0 | 10/11 (`main=2`) | **Yes (11/11)** | **7 on 8 routes** |
| iPhone | `390 × 844` | None (0/11) | 0 | 10/11 (`main=2`) | **Yes (11/11)** | **7 on 8 routes** |
| Large mobile | `430 × 932` | None (0/11) | 0 | 10/11 (`main=2`) | **Yes (11/11)** | **7 on 8 routes** |
| Small tablet | `600 × 960` | None (0/11) | 0 | 10/11 (`main=2`) | **Yes (11/11)** | **7 on 8 routes** |
| iPad portrait | `768 × 1024` | None (0/11) | 0 | 10/11 (`main=2`) | **Yes (11/11)** | **7 on 8 routes** |
| iPad landscape | `1024 × 768` | None (0/11) | 0 | 10/11 (`main=2`) | **Yes (11/11)** | N/A (pointer) |
| Laptop | `1280 × 720` | None (0/11) | 0 | 11/11 (`main=2`) | **Yes (11/11)** | N/A (pointer) |
| Standard laptop | `1366 × 768` | None (0/11) | 0 | 11/11 (`main=2`) | **Yes (11/11)** | N/A (pointer) |
| Desktop | `1920 × 1080` | None (0/11) | 0 | 11/11 (`main=2`) | **Yes (11/11)** | N/A (pointer) |
| Large desktop | `2560 × 1440` | None (0/11) | 0 | 11/11 (`main=2`) | **Yes (11/11)** | N/A (pointer) |

*(Note: `/admin` showed `main=1` while in loading spinner at mobile viewports, then `main=2` once loaded at `1280×720`.)*

---

## 2. Page-by-Page Browser Audit Summary

| Route | `main` Count | Broken Imgs | Unlabeled Inputs | Console Errors | Key Observed Issues |
|---|---|---|---|---|---|
| `/` | 2 | 0 | 2 (`AIExperience`) | 0 | PWA banner overlaps collage photo on desktop; stuck cursor dot at `(0,0)`; Western stock hero photos vs Indian alt text; no `<Toaster />` mounted so login errors silently fail. |
| `/gallery` | 2 | 0 | 0 | 0 | On `320×568`, **PWA install banner completely covers the category filter buttons**. Lightbox lacks focus trap / scroll lock. |
| `/services` | 2 | 0 | 0 | 0 | Image `ERR_ABORTED` events logged during rapid navigation; otherwise clean responsive alternation. |
| `/about` | 2 | 0 | 0 | 0 | Footer `#faqs` link has no matching `id="faqs"` target. |
| `/contact` | 2 | 0 | **7** | 0 | All 7 form fields lack `htmlFor`/`id`. Form submission is simulated (does not call backend). |
| `/access-photos` | 2 | 0 | 3 | 0 | On `320×568`, **PWA banner covers the PIN input field**! |
| `/invite/DEMO-CODE` | 2 | 0 | 0 | 0 | Shows "Invitation Unavailable" cleanly when backend is offline/invalid. |
| `/dashboard` | 2 | 0 | 0 | 0 | Unauthenticated visitors see Facial Verification screen instead of redirecting to login. On `320×568`, **PWA banner covers "Use Camera" & "Upload File" buttons**! |
| `/admin` | 1–2 | 0 | 1 | 0 | **Flashes full Admin Dashboard** even when backend is offline/unauthenticated (`isAdminLoggedIn` defaults to `true`). |
| `/privacy-policy` | 2 | 0 | 0 | **1 (`EXCEPTION: Uncaught`)** | Uncaught browser exception recorded on `/privacy-policy` during isolated audit (requires manual DevTools inspection to capture full stack trace). |
| `/terms` | 2 | 0 | 0 | 0 | Clean readable layout. |

---

## 3. Visually Confirmed Issues (Screenshots Captured)

Saved under `AUDIT_REPORTS/screenshots/`:
1. [home_small-mobile_320x568.png](file:///d:/Sidana%20Studio/AUDIT_REPORTS/screenshots/home_small-mobile_320x568.png) — Shows stuck orange `cursor-dot`/`cursor-ring` at top-left `(0,0)`. Typography, header, and CTAs stack cleanly with zero clipping.
2. [home_ipad-portrait_768x1024.png](file:///d:/Sidana%20Studio/AUDIT_REPORTS/screenshots/home_ipad-portrait_768x1024.png) — Clean tablet layout; PWA install banner overlaps bottom-right collage frame; hero photos are Western white-dress stock.
3. [home_laptop_1280x720.png](file:///d:/Sidana%20Studio/AUDIT_REPORTS/screenshots/home_laptop_1280x720.png) — Exact editorial palette, serif hierarchy, and nav alignment look polished; **PWA banner overlaps bottom collage photo** with no close button; Western stock photography does not match Indian wedding alt text.
4. [home_desktop_1920x1080.png](file:///d:/Sidana%20Studio/AUDIT_REPORTS/screenshots/home_desktop_1920x1080.png) — Crisp wide-screen proportions; marquee strip visible cleanly; PWA banner overlaps marquee strip bottom-right.
5. [gallery_small-mobile_320x568.png](file:///d:/Sidana%20Studio/AUDIT_REPORTS/screenshots/gallery_small-mobile_320x568.png) — **HIGH UX DEFECT:** Undismissable PWA install banner sits directly over the category filter pills on 320px mobile.
6. [access-photos_small-mobile_320x568.png](file:///d:/Sidana%20Studio/AUDIT_REPORTS/screenshots/access-photos_small-mobile_320x568.png) — **HIGH UX DEFECT:** Undismissable PWA install banner covers the invite/PIN form card on 320px mobile.
7. [dashboard_small-mobile_320x568.png](file:///d:/Sidana%20Studio/AUDIT_REPORTS/screenshots/dashboard_small-mobile_320x568.png) — **HIGH UX DEFECT:** Undismissable PWA install banner directly blocks the "Use Camera" and "Upload File" buttons on 320px mobile; unauthenticated user is shown Selfie Enrollment instead of login.
8. [admin_small-mobile_320x568.png](file:///d:/Sidana%20Studio/AUDIT_REPORTS/screenshots/admin_small-mobile_320x568.png) — Shows stuck cursor dot at `(0,0)` and loading spinner while backend is offline.
9. [admin_laptop_1280x720.png](file:///d:/Sidana%20Studio/AUDIT_REPORTS/screenshots/admin_laptop_1280x720.png) — **HIGH AUTH FLASH BUG:** Full Admin Dashboard renders ("No events found") even with backend stopped/unauthenticated!

---

## 4. Accessibility & Touch-Target Findings
- **Touch targets:** Footer social circles (`Instagram`, `Facebook`, `Twitter / X`, `Pinterest`) are `32×32px`, plus 3 small footer text links fall below `36px` height on `320–768px`. Recommend increasing to `40–44px` minimum.
- **Form labels:** `/contact` (7 unlabeled), `/access-photos` (3 unlabeled), `/` `AIExperience` (2 unlabeled), `/admin` (1 unlabeled). Wire explicit `htmlFor`/`id` pairs.
- **Landmarks:** Remove redundant `<main>` from individual pages (keep single `<main>` in `layout.tsx`).
- **Motion:** Add `@media (prefers-reduced-motion: reduce)` for marquee, hero stamp spin, and Framer Motion transitions.
- **Keyboard/Modals:** Add `Escape` key closing, focus trap, and `role="dialog" aria-modal="true"` to all modals and lightboxes.
- **Note on `overflow-x: hidden`:** Both `html` and `body` enforce `overflow-x: hidden`, which hid no measured overflow here (`docSW === vw`), but should be audited carefully because it can break `position: sticky` in some mobile browsers.

---

## 5. Untested Interactive Flows (Require Physical Devices / Live Backend)
- Live mobile front-camera stream (`getUserMedia({ facingMode: 'user' })`) & permission denial UX on iOS Safari / Android Chrome.
- Dynamic mobile browser URL-bar height (`100dvh` vs `min-h-screen`) and on-screen keyboard overlay on PIN inputs.
- Slow 3G network throttling behavior on 3,000-photo gallery grids.
- Authenticated `/dashboard` matched gallery rendering & `/admin` live ingestion monitor with real backend.
