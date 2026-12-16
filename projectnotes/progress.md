# Progress

What was built or changed, oldest first, with the commit. Details of each rule live in `guidelines/`; decisions in [decisions.md](decisions.md). Entries before 2026-11-18 were rebuilt from git history after the original untracked log was lost.

## 2026-11-14 to 2026-11-16: foundations

- `9cd1c10` Workspace scaffold: pnpm monorepo, `apps/web`, `apps/api`, `packages/shared`.
- `8c8c1a3` PostgreSQL 18 local setup documented (`guidelines/stack.md`).
- `39aab48` Login, server-side sessions, user administration, permissions (`can()`).
- `96f1da4` Projects, machines and revisions: release with notes freezes a revision (snapshots); the next revision starts as a copy.

## 2026-11-17: cabinets, catalog, platen editor

- `1dc634a` Cabinets, openings on each face (windows, round and rectangular holes, cable glands, gland arrays), with overlap and off-face warnings. Face origin moved to the top-left corner (migration `opening_origin_top_left`).
- `20554b5` Component catalog with per-kind fields, Types page (cabinet and component types), pictures (local image store), components mounted in round holes.
- `5015562` Platen editor part 1: part list, canvas with zoom, pan and grid snap, drag from the list, rail / gutter length handle, lock, warnings. Built-in DIN rail (migration `builtin_din_rail`). Rotation limited to 0° / 90° (migration `rotation_0_90`).
- `35f62ff` Part 2, snapping: rail snap by rail edge offset, side by side, turning with vertical rails; a rail carries its parts (also in the API); alignment guides; grid fallback; Alt turns snapping off.
- `dcf1206` Part 3, terminal strips: count, colour, group label, bridged levels; "N pcs" caption and dividers (migration `terminal_strips`).

## 2026-11-18

- `be34bf0` Part 4: batch endpoint `POST …/layout/changes` (one transaction); undo / redo (100 steps, nudges merge); multi-select (Shift / Ctrl + click, Shift + drag area, Ctrl + A); group drag; arrow-key nudge; delete; lock all.
- `fb38d31` README and AGPL-3.0 license; repo pushed public.
- `ea65ea1` Part captions rotated 90° counterclockwise (rails and gutters excepted); caption font cap 13 px.
- `28e7452` Catalog flag `stackable` renamed to `snappable`, on by default; released snapshots rewritten (migration `rename_stackable_to_snappable`).
- `1685def` Dragging a part on a rail moves its unbroken row; middle-drag moves one part.
- `51396a4` Safety component kind (migration `safety_kind`).
- `2e2638f` Rail and gutter captions show the cut length in mm and inches; rail captions lifted off the centre line.
- `ae283f7` Expandable parts placed as a row of modules (migration `expandable_parts`).
- `66368a8` Part list grouped by kind and type; component type fill colours (migration `component_type_fill_color`).
- `1090ed5` Dimensions toggle: X/Y dimension lines for rails and gutters.
- `5548686`, `5090929` Export the platen as a PNG drawing sheet (legend, title block, dimensions).
- `af02bd4` Export printable Letter pages at a standard scale, with a grouped parts list.
- `f4f394e` Relay component kind with its base in the same entry (migration `relay_kind`).
- `166b7de` Copy / paste parts on the same platen.
- `b267f5b` 40 mm wire space above and below terminal strips, with warnings.
- Second dev machine brought up to date; snapshot migrations checked on a copy of a database with a released revision (25 / 25 pass). Checks: 315 tests pass.
- `projectnotes/` started (this folder).
- `4aee72d`, `70531e7` README Features rewritten; `CHANGELOG.md` added (upgrade steps, then each change with its commit).
- Untracked notes (`localnotes/`, `agentNotes/`) are shared between the two dev PCs through a synced folder, merged both ways on request (rule in `CLAUDE.md`). `bugs.md`: dimension spacing constants now in `drawing.ts`.
- Cabinets: 1 or 2 doors (migration `cabinet_doors`, hinge side `BOTH`, check `cabinets_doors`); 2 doors fix the hinges and the mounting; one default window per door; "across both doors" warning on FRONT. First change made for the two-session sync practice.
- Notes sync layout: the shared notes folder now holds one folder per PC (named by hostname); each session writes only its own and reads the other's (`CLAUDE.md` rule updated).
- Cabinet doors checked in the browser by the owner (2026-11-19).
- Side labels: every cabinet face view and the platen (editor and both exports) name the face past each edge (TOP, BOTTOM, LEFT, RIGHT, FRONT, BACK), so a side view shows where the others are. `faceNeighbours()` in `packages/shared/src/faces.ts`; `SideLabels` component; export layouts make room for them.
- Bottom plate (2026-11-20): opening kind `BOTTOM_PLATE` (BOTTOM only, rounded corners, `corner_radius`; migration `bottom_plate` rewrites the check `cabinet_openings_shape`). "Bottom plate: yes / no" switch (`PUT …/bottom-plate`) adds one at 70% of the bottom, centred, 10 mm corners. Holes crossing the plate's edge are flagged; holes wholly on or off it aren't.
- Installing (2026-12-04): `INSTALL.md` (Docker and Dokploy; without Docker on Linux and Windows). `Dockerfile` and `compose.yml` (app, PostgreSQL 18, SeaweedFS 4.56). The API serves the built web app (`WEB_DIR`, `apps/api/src/web.ts`); `S3ImageStore` (`IMAGE_STORE=s3`, creates its bucket); seed moved to `apps/api/src/seed.ts` and built, with `db:deploy` / `db:seed` scripts; `prisma` is now a runtime dependency. The production build was run locally (web app, assets, page links, API on one port).
- First Dokploy deploy (2026-12-04) failed at the image build: no `DATABASE_URL` for `prisma generate`. `Dockerfile`: placeholder URL in the build stage, OpenSSL in the base image.
- Deployed on Dokploy after `14434d9` (owner, 2026-12-04): app healthy, domain, admin seeded.
- Catalog export / import, step 1 (2026-12-04): `CatalogFile` and preview / apply schemas (`packages/shared/src/schemas/catalogFile.ts`); `componentInputOf()` (inverse of `componentColumns()`, round-trip tested for every kind); `diffCatalog()` and `checkCatalogSelection()` (`packages/shared/src/catalogFile.ts`). Checks: 159 shared, 36 web, 186 API tests.
- Catalog export / import, step 2 (2026-12-09): `GET /api/catalog/export`, `POST /api/catalog/import/preview`, `POST /api/catalog/import/:token` (`apps/api/src/routes/catalog.ts`, `services/catalogTransfer.ts`); `fflate` 0.8.4 added to the API; uploads wait 15 minutes in memory (5 at most). Expandable-row rule added to `diffCatalog()`. Checks: 160 shared, 36 web, 199 API tests.
- Catalog export / import, step 3 (2026-12-14): Components page **Export catalog** (any user) and **Import catalog…** (Components permission); `ImportCatalogModal` (pick ZIP → preview per table with new / changed / same / error, ticks, "Tick all changed", apply → summary); tick rules and change text in `importSelection.ts` (a component brings its new type; unticking a type drops its components). Checks: 160 shared, 39 web, 199 API tests.
- Catalog export / import, step 4 (2026-12-14): owner tested dev → Dokploy (new components, changed descriptions, pictures through SeaweedFS); CHANGELOG, README, plan marked done.
- Platen editor properties panel shows the selected part's picture (2026-12-14; click opens it full size): `imagePath` added to `PlacedPart`, from the live catalog in working revisions, from the snapshot in released ones. Checks: 160 shared, 39 web, 199 API tests.
- Safety controller kind (2026-12-14, plan `plans/2026-12-14-safety-controller-kind.md`): `SAFETY_CONTROLLER` after SAFETY (migration `safety_controller_kind`, `ADD VALUE … AFTER`; `components_expandable_kind` widened, compared as text); Standard fields, expandable, not hole-mountable, grape outline. Checks: 162 shared, 39 web, 200 API tests.
- Component form **Centre on rail** (2026-12-14): fills the rail edge offset with `centredRailEdgeOffset()` = (height − 35 mm) / 2 (base height for a relay on a base; none under 35 mm). Checks: 163 shared, 39 web tests.
- Through-hole kind, step 1 (2026-12-14, plan `plans/2026-12-14-through-hole-kind.md`): `THROUGH_HOLE` after RELAY with shape (round / rectangular), body size, clearance, optional flange (`ThroughHoleAttributes`, `throughHoleOf()`, `canPlaceOnPlaten()`); `openingShape()` takes a part's cut, `flangeShape()` / `openingFootprint()`, `openingWarnings()` checks flanges (bottom plates: cut only). Migration `through_hole_kind`: enum value, `cabinet_openings_shape` rewritten (a hole holding a part has no own size; only holes hold parts), `components_through_hole`. Checks: 174 shared, 39 web, 200 API tests.
- Through-hole kind, step 2 (2026-12-15): openings take through-hole parts (`fitsHole()`: active, through-hole, the hole's shape; a hole holding one has no own size) and return `throughHole` (cut + flange); older round holes keep a Standard / Safety / Fuse part with their diameter; a part's shape is locked while in a hole (API and import); placements refuse the kind; released openings read their snapshot (bug fix, glands too). Checks: 176 shared, 39 web, 206 API tests.
- Through-hole kind, step 3 (2026-12-15): catalog form (shape, body, clearance with the cut shown, optional flange and depth; mm only, so a fine clearance isn't rounded away; shape locked in use); catalog list shows hole and flange; opening form picks a through-hole part for round and rectangular holes and then hides the size fields (cut shown from the catalog); face drawing shows the flange dashed and the part number as caption; openings list shows cut and flange; platen part list leaves the kind out. Checks: 176 shared, 39 web, 206 API tests.
- Through-hole kind, step 4 (2026-12-15): guidelines (`data-model.md` openings, hole rule, kind rows for SAFETY_CONTROLLER and THROUGH_HOLE, import refusals; `platen-editor.md` expandable kinds and part list; `units-and-coordinates.md` rect hole with a part), CHANGELOG, README, decisions. Both plans done. Checks: 176 shared, 39 web, 206 API tests.
- API test time limit raised to 20 s (2026-12-15): fixes the timeouts seen in full runs with the dev servers up; 206 API tests passed in 3 runs.
- Rail / gutter length handle ignores the middle mouse button (2026-12-15).
- Platen warning fill (2026-12-16): parts with a warning keep their fill, striped with black or white (`stripeTile()`, `blend()` in `apps/web/src/features/layout/colors.ts`), red outline; guidelines updated. 41 web tests.
- Terminal end plates, step 1 (2026-12-16, plan `plans/2026-12-16-terminal-end-plates.md`): `EndPlate` in `TerminalBlockAttributes` (thickness, LEFT / RIGHT, optional part number; `endPlateOf()`); placements get `end_plate` (migration `terminal_end_plate`, check `placements_end_plate`: only strips with a colour, i.e. terminal blocks); `footprint()`, `lengthAlongRail()` and snapping count the plate when it's on (`placedEndPlate()`); `withEndPlate()` keeps the terminals in place when switching. Checks: 183 shared, 41 web, 206 API tests.
- Terminal end plates, step 2 (2026-12-16): the API takes `endPlate` on create, update and batches; a new TERMINAL_BLOCK strip starts with it on when the part has a plate; switching on is refused for other kinds ("Only terminal blocks have an end plate") and for terminals without one in the catalog; the next revision's copy keeps it. Checks: 183 shared, 41 web, 210 API tests.
- Terminal end plates, step 3 (2026-12-16): component form (End plate switch, thickness, Left / Right, part number); properties panel switch with thickness, side and part number, keeping the terminals in place (`withEndPlate()`); the plate drawn as a darker bar at its end, terminals, bridges and group label after it; new strips start with it on (snapping counts it); undo and paste carry it. Checks: 183 shared, 43 web, 210 API tests.
- Terminal end plates, step 4 (2026-12-16): checked in the browser by the owner; guidelines (`data-model.md` kind row and `end_plate`, `platen-editor.md` strips), CHANGELOG, decisions, open items. Plan done.
