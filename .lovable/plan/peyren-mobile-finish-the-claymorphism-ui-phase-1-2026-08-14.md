# Peyren Mobile — finish the claymorphism UI (Phase 1)

Your uploaded mobile design (`home-sync-mobile-main`) is a TanStack Start app on the same stack as this project. The clay design system, phone shell, mock data model and the whole tenant flow already exist. The owner side is a dashboard and a layout that links to five tabs whose screens were never built, so tapping most owner tabs currently lands on nothing.

This plan brings that design into this project and completes every missing screen, in the same clay language, still UI-only with mock data.

## Step 1 — Bring the design in

Copy the uploaded mobile app into this project (excluding git metadata): `src/styles.css` clay tokens, `src/components/clay/*`, `src/components/ui/*`, `src/data/mock.ts` + `types.ts`, `src/lib/app-state.tsx`, and all existing routes. Install the extra dependencies it needs (recharts, radix packages, lucide, sonner, etc.). This replaces the blank placeholder index with the splash/onboarding screen.

## Step 2 — Build the missing screens

Owner (all new):
- `/owner/onboarding` — first building setup wizard (building name, address, floors, flats per floor) in clay steps; the owner layout already redirects here.
- `/owner/buildings` — building list → floors → flats drilldown, flat status/rent/tenant chips, add/edit via bottom sheets.
- `/owner/properties` — flat portfolio list with filters (vacant/occupied) and property form sheet.
- `/owner/requests` — join requests and move-out requests with approve/reject actions and govt-ID preview.
- `/owner/tenants` — tenant list + tenant detail (flat, rent, payment history, contact, message shortcut).
- `/owner/billing` — monthly bill generation and lock, per-flat rent + electricity breakdown, payment status.
- `/owner/messages` — per-tenant chat threads and a building broadcast composer.
- `/owner/plans` — pricing tiers and current subscription (mock).
- `/owner/settings` — settings hub reusing the existing clay settings components.

Shared / tenant gaps:
- `/notifications` — the top bar bell links here on every screen; currently missing.
- Tenant bill detail — clay breakdown screen (rent + electricity units, rate, total) with a pay CTA reached from `/tenant/bills`.

## Step 3 — Wire and polish

- Extend `src/data/mock.ts` with the rows the new screens need (move-out requests, per-flat bill rows, notification items, activity log) using the existing `types.ts` shapes so Phase 2 can swap in live data.
- Bottom-sheet interactions for all add/edit forms; swipe or button actions on request cards.
- Every route gets its own `head()` title/description, matching the pattern already used in the tenant routes.
- PWA touches: app manifest, icons, theme colors, standalone launch.
- Role switcher stays available so both trees can be previewed without a backend.

## Technical notes

- Routes follow the existing flat dot convention (`owner.buildings.tsx`, `owner.buildings.$buildingId.tsx`, etc.) with `createFileRoute` strings matching filenames.
- All colors/shadows come from the clay tokens already defined in `src/styles.css` (`clay`, `clay-inset`, `clay-primary`, `press`) — no hardcoded colors.
- Charts use recharts with CSS-variable fills, as in the existing owner dashboard.

## Out of scope (Phase 2)

Supabase data, real auth and MSG91 OTP, Razorpay payments, push notifications, Capacitor packaging.
