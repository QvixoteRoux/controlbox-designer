# Bugs and corrections

Open ones first. When one is fixed, move it to "Fixed" with the date and commit.

## Open

- **Dimension labels may overlap** on rails or gutters with very close values. Tune `DIM_FIRST` / `DIM_STEP` in `apps/web/src/features/layout/drawing.ts` after seeing it (2026-11-18).

## Fixed

- **Type fill hidden on parts with a warning:** the red warning tint replaced the type's fill colour (2026-11-18). A part with a warning now keeps its fill, striped with black or white, under a red outline (owner chose stripes, 2026-12-16).
- **Middle button dragged a rail's length handle:** `Konva.dragButtons` is global, so the middle-drag for single parts also moved the rail and gutter length handle (2026-11-18). The handle now stops a middle-button drag at once and snaps back; left-button and touch drags work as before (`PlacedShape` in `apps/web/src/features/layout/LayoutCanvas.tsx`, 2026-12-15).
- **Flaky API test timeouts under load:** a few API tests (projects, users) sometimes ran past vitest's 5 s limit in a full run with the dev servers up, and passed alone (seen 2026-11-17 and twice on 2026-12-14). Password hashing is slow on purpose. The limit is now 20 s (`testTimeout` / `hookTimeout` in `apps/api/vitest.config.ts`); three full runs with the dev servers up passed (2026-12-15).
- **Released openings read the live catalog:** the cabinet view drew a released opening's gland (hole diameter) and mounted part from the catalog, not from the snapshot taken on release, so editing a gland changed released cabinets. `getCabinet()` now reads the snapshot (`toOpening()` in `apps/api/src/services/cabinets.ts`); found while building the through-hole kind (2026-12-15).
- **Docker build failed on Dokploy:** `prisma generate` (in the API build) loads `prisma.config.ts`, which needs `DATABASE_URL`, and the build stage had none. The build stage now sets a placeholder URL (generate never connects). The slim base image also lacked OpenSSL, which `prisma migrate deploy` needs at every start: now installed (2026-12-04).
- **Revision copy dropped terminal strip fields** (count, colour, group label, bridges): caught before commit and covered by a test (2026-11-17, `dcf1206`).
- **Released snapshots after the catalog changes** (`stackable` → `snappable`, `expandable`, `fillColor`): the migrations rewrite them. Checked on a copy of a real database with a released revision: 25 of 25 snapshots match the new schemas (2026-11-18; migrations from `28e7452`, `ae283f7`, `66368a8`).
- **Terminal dividers invisible in dark mode:** drawn in a colour that contrasts with each housing colour (2026-11-17, `dcf1206`).
