# Owner decisions

Decisions that shape the product, grouped by area. The rules they led to are in `guidelines/`; this file says what was decided and when.

## Working style

- Plan first and wait for an OK; one feature at a time, pausing after each part (from the start).
- Commit and push only when asked (from the start).
- Changes to `guidelines/` or the database schema are proposed and agreed first; an approved plan covers what it lists (from the start).

## Accounts

- Login is exact-case; usernames are unique ignoring case (2026-11-17).

## Cabinet faces

- Origin at the top-left corner of each face, viewed from outside; +x right, +y down (2026-11-17).
- Round holes and glands are placed by their centre; windows and rectangular holes by their top-left corner. Stored that way in the database (2026-11-17).
- Gland arrays: x/y is the centre of the first (top-left) hole; the array grows right and down (2026-11-17).
- Every face view, and the platen on screen and in exports, names the face past each of its four edges, using the app's face names (BACK, not "rear") (2026-11-19).

## Cabinets

- A cabinet has **1 or 2 doors**. 2-door cabinets have two vertical doors, the left one hinged on the left and the right one on the right, and they can't be mounted rotated (they're large). 1-door cabinets stay as before (2026-11-18).
- Openings on FRONT that cross the middle of a 2-door cabinet get a warning; "Window: yes" adds one window per door (2026-11-18).
- **Bottom plate**, the name for the opening under a metal cabinet's removable, screwed-on bottom lid. It's rectangular with rounded corners. With no measurements yet, "Bottom plate: yes" adds one at 70% of the bottom face each way, with 10 mm corners, editable. Holes may go on the plate or beside it; a hole crossing its edge gets a warning (2026-11-20).

## Catalog

- **Catalog export / import** (2026-12-04): one ZIP with the JSON and the pictures, the whole catalog (component types, cabinet types, cable glands, components). Import shows a preview (new / changed / same / errors) and applies only the ticked rows; changed rows are unticked by default; nothing is deleted. Plan: [plans/2026-12-04-catalog-export-import.md](plans/2026-12-04-catalog-export-import.md).
- No image size limits (a 20 MB technical cap remains); PNG, JPEG, WebP (2026-11-17).
- Standard parts and fuses may be typed in inches, rounded to the nearest whole mm (2026-11-17).
- DIN rail: 35 mm wide, 2000 mm stock, cut to fit; mounting holes ignored (2026-11-17).
- **The DIN rail is built in**: one fixed TS35 × 7.5 rail, no new rail components, since the size is standard across manufacturers (2026-11-17). A 15 mm rail could be a second built-in later.
- Wire ducts (gutters): the width matters on the platen; height only for 3D; 2000 mm stock, cut to fit (2026-11-17).
- Terminal blocks: 1–4 levels (4 is rare). Ground terminals: always 1 level, half green / half yellow (2026-11-17).
- `stackable` renamed to **snappable** (butts up side by side on a rail), on by default. "Stackable" is kept for parts mounted on top of each other as a tower (2026-11-18).
- New kind **Safety**, listed right after Standard, drawn in yellow, can mount in round holes (2026-11-18; since 2026-12-14 only through-hole parts are picked for holes).
- **Expandable** parts (Standard, Safety, Fuse) can be placed as a row of identical modules, like terminal strips (2026-11-18).
- New kind **Safety controller**, listed right after Safety, drawn in grape, Standard fields, can be expandable, not for round holes (2026-12-14).
- Component types get an optional fill colour: **outline by kind, fill by type** (2026-11-18).
- **End plates** (2026-12-16): the catalog terminal block gives the thickness, one side (left = the strip's start, right = its end) and an optional part number; each placed strip switches it on or off (on for new strips). Terminal blocks only. The plate takes rail length; switching keeps the terminals in place.
- Warnings on the platen: the part keeps its fill, **striped** at 45° with black or white (whichever contrasts more), under a red outline (2026-12-16).
- New kind **Relay**: the base (socket) is typed in the same catalog entry, with its own part number and size, plus the mounted depth (2026-11-18).
- New kind **Through-hole**, listed after Relay: round or rectangular parts mounted in cabinet face holes, never on the platen. Body size + **clearance** (total added to each dimension) = the cut; optional **flange** centred on the hole. Only through-hole parts go in holes from now on; holes that already hold a Standard / Safety / Fuse part keep it. The hole size comes live from the catalog and is frozen on release (2026-12-14).

## Platen editor

- Parts are drawn as coloured outlines, not pictures (2026-11-17).
- Rails are horizontal by default and can be vertical (2026-11-17).
- **Rotation is 0° or 90° only**: 180° and 270° look the same as outlines (2026-11-17).
- No snap-tolerance setting: snapping means parts on a rail sit side by side (2026-11-17).
- Parts snapped to a vertical rail **follow the rail's orientation** (2026-11-17).
- Terminal strips: a 1-D array along the rail, optional group label, bridged levels, colour (light grey default, dark grey, beige, red, green, blue, yellow). Ground terminal strips: count only (2026-11-17).
- Terminal numbering: the group label only, for now (2026-11-17).
- Strips show the count on a second caption line, under a divider, and a line between each terminal (2026-11-17).
- Part captions are rotated 90° counterclockwise, except on rails and gutters (2026-11-18).
- Dragging a part on a rail moves the unbroken row it's in; middle-drag moves only that part (2026-11-18).
- Rail and gutter captions show the cut length in mm and inches (2026-11-18).
- Dimensions (toolbar toggle, off by default) measure from the platen's top-left origin to each rail's or gutter's start end and centreline, in mm and inches (2026-11-18).
- 40 mm of wire space is kept free above and below terminal strips; this applies to both terminal kinds, ground terminals included (2026-11-18, confirmed by the owner the same day).

## Installing

- Two ways to install, both documented in `INSTALL.md`: Docker (also on Dokploy) and without Docker, on Linux and on Windows (2026-12-04).
- In production the API also serves the built web app, so an install is one process behind a reverse proxy (2026-12-04).
- Production pictures go in an S3 bucket. **SeaweedFS** replaces MinIO, whose free edition stopped publishing images and binaries in October 2025 and went into maintenance mode in December 2025. The store speaks plain S3, so any S3 service also works (2026-12-04).

## Repository

- Public on GitHub (2026-11-17).
- License: **AGPL-3.0-or-later**, copyright Qvixote Roux (2026-11-18).
- Progress, open items, plans and bugs are tracked in `projectnotes/` (2026-11-18).
