# Data model

Source of truth: `apps/api/prisma/schema.prisma` + `apps/api/prisma/sql/constraints.sql`.
This file explains the _why_ and the parts stored as JSON.

## Overview

```
Project 1─* Machine 1─* MachineRevision 1─* Cabinet 1─0..1 Platen 1─* Placement *─1 Component
                                             Cabinet 1─* CabinetOpening ─0..1 CableGland
                                                                        ─0..1 Component (mounted in hole)
CabinetType 1─* Cabinet          ComponentType 1─* Component
User 1─* Session
```

## Projects and machines

- A **project** is identified by its `name` (free text, unique).
- `customer`: plain text, not a lookup table. The UI can suggest existing values, but there's nothing to manage.
- A project has one or more **machines**. Each machine is its own design with its own drawing and revision history.
  - `name`: free text, unique within the project.
  - `quantity`: how many identical copies of this machine get built (≥ 1).
- `extra` (JSON) on both: fields added later. Promote a field to a real column once it's used for filtering or sorting.

## Cabinets

- `number` is unique within a revision.
- `type` comes from the `cabinet_types` lookup table. Seed it with Control, Power, Jumper, Safety, Motion, Comms and General; admins can add more later.
- `number` defaults to the next free number in the revision when left out.
- Height and width must be more than 50 mm, so the default platen fits.
- **Doors** (owner, 2026-11-18): `doors` is 1 (default) or 2.
  - 1 door: one hinge side (LEFT, RIGHT, TOP, BOTTOM or NONE) and any mounting (`up_face`), as before.
  - 2 doors: two vertical doors meeting in the middle of FRONT. The left door is hinged on the left and the right door on the right (`hinge_side = BOTH`), and the cabinet is mounted as manufactured (`up_face = TOP`): these are large cabinets that can't be mounted rotated. DB check `cabinets_doors`; the API refuses other combinations (400). Left out, hinge side and mounting follow the doors; switching to 2 doors sets them, switching back to 1 sets the hinge to LEFT.
  - An opening on FRONT of a 2-door cabinet that crosses the middle line gets an "across both doors" warning (`crossesDoors()` in `packages/shared/src/faces.ts`). Touching the line doesn't count.
- **Window yes/no is derived**: a cabinet has a window when it has an opening of kind `WINDOW`. The Yes/No switch (`PUT …/window`):
  - Yes: if there's no window, adds one centred on FRONT at half the door's width and height; on a 2-door cabinet, one per door, centred in each (`defaultWindows()` in `packages/shared/src/faces.ts`). No form; edit them in the openings list.
  - No: removes **every** window on the cabinet. Holes and glands stay.
- **Bottom plate yes/no is derived** the same way (owner, 2026-11-20), from openings of kind `BOTTOM_PLATE`: the opening under a removable, screwed-on plate. The switch is `PUT …/bottom-plate`:
  - Yes: if there's none, adds one centred on BOTTOM at 70% of its width and depth, with 10 mm corners (`defaultBottomPlate()` in `faces.ts`). Edit it in the openings list.
  - No: removes every bottom plate. Holes stay.
- Every cabinet gets a platen row on creation (default size). `has_platen` off keeps the row, so switching it back on restores the size and layout.
- `other_voltages`: a list of strings, which can be empty.

## Openings (`cabinet_openings`)

| kind         | uses                                                                                  |
| ------------ | ------------------------------------------------------------------------------------- |
| WINDOW       | face, x, y, width, height                                                             |
| RECT_HOLE    | face, x, y, width, height, or a through-hole part (the size then comes from the part) |
| ROUND_HOLE   | face, x, y, diameter, or a through-hole part                                          |
| CABLE_GLAND  | face, x, y, gland (the diameter comes from the catalog)                               |
| BOTTOM_PLATE | BOTTOM only, x, y, width, height, corner_radius (≤ half the short side)               |

A database check rule enforces the right fields for each kind (`cabinet_openings_shape`): a hole has its own size, or no size and a part.

- Openings that stick out past their face, or overlap another opening on the same face, are **saved anyway** and shown in red as warnings (`openingWarnings()` in `packages/shared/src/faces.ts`). Face sizes follow `guidelines/units-and-coordinates.md`.
  - A hole and a bottom plate only count as overlapping when the hole **crosses the plate's edge**. Holes wholly on the plate or wholly beside it are fine, since holes may be cut in either (owner, 2026-11-20). The rounded corners count as cut away.
- A gland opening needs an active gland when it's created or switched to another gland; it keeps its gland if that gland is deactivated later.
- **Gland arrays** (`POST …/openings/gland-array`, cable glands only): columns × rows of one gland. x / y is the **centre of the first (top-left) hole**; the grid grows to the right and down (+x, +y), spaced **centre to centre** by `pitchX` / `pitchY` (`gridPositions()` in `faces.ts`). At most 200 holes.
  - Saved as separate CABLE_GLAND openings (no array record), all in one transaction; edited and deleted one by one afterwards.
  - A label becomes a numbered prefix ("PG" → PG1, PG2…), row by row from the first hole. With one hole the label is kept as is.
  - The form warns before saving when the pitch is smaller than the hole diameter (neighbours overlap) or holes stick out past the face (`gridWarnings()`). Saving is still allowed.
- A **round or rectangular hole** can hold a THROUGH_HOLE part of the same shape (`component_id`, `fitsHole()`). The hole's size is then the part's cut, read live from the catalog and frozen in the release snapshot. A new choice must be active; the hole keeps a part deactivated later. Changing the hole to another kind clears it. Round holes that held a STANDARD, SAFETY or FUSE part before 2026-12-14 keep it and their typed diameter, but new picks are through-hole only (owner, 2026-12-14).
  - The **flange** is drawn dashed, centred on the hole. It counts for the overlap, outside and across-the-doors warnings; against a bottom plate's edge only the cut counts.

## Catalog (`components`)

One table for every catalog item. The common columns are manufacturer, part number, code, type, input voltage, phases, height/width/depth, rail mount, rail edge offset, snappable, expandable and image. **Expandable** (STANDARD, SAFETY, SAFETY_CONTROLLER and FUSE only, check `components_expandable_kind`; owner 2026-11-18): the part is placed as a row of identical modules, like a terminal strip (see `guidelines/platen-editor.md`). It can't be turned off while a working revision places it with a count above 1.

`kind` decides which fields the form and API take, and what `attributes` (JSON) holds. Each kind has its own input schema in `packages/shared/src/schemas/component.ts`; `componentColumns()` fills in the columns a kind doesn't use.

| kind              | input                                                                                                                                                   | attributes                                                                          | notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| STANDARD          | W × H × D, voltage, phases, rail mount + offset, snap, expand                                                                                           | `{}`                                                                                | Most devices. Sizes can be typed in inches (rounded to whole mm).                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| SAFETY            | same as STANDARD                                                                                                                                        | `{}`                                                                                | Safety devices (e-stops, safety relays…), owner 2026-11-18. Listed right after STANDARD and drawn in yellow on the platen; otherwise treated like STANDARD.                                                                                                                                                                                                                                                                                                                                                           |
| SAFETY_CONTROLLER | same as STANDARD                                                                                                                                        | `{}`                                                                                | Safety controllers (PNOZmulti, Flexi Soft…), owner 2026-12-14. Listed right after SAFETY and drawn in grape; can be expandable (controller + expansion modules as one row). Not hole-mounted.                                                                                                                                                                                                                                                                                                                         |
| FUSE              | same as STANDARD                                                                                                                                        | `{ amperage, poles }`                                                               | Fuse holder and fuse are one item. Inches allowed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| RELAY             | relay W × H × D, coil voltage, phases, rail mount + offset, snap; **Base mount** (default on): base manufacturer, part number, W × H × D, mounted depth | `{ baseMount, relay, base, mountedDepth, baseRailEdgeOffset }`                      | Owner 2026-11-18. A relay usually plugs into a base (socket, its own part number) typed in the same entry. Base mounted: the row's width / height are the **outline** of both (the larger in each direction, relay centred on the base), depth = the typed mounted depth, and `rail_edge_offset` = the base's typed offset + how far the relay sticks out above the base (`relayOutline()`); `attributes` keeps everything as typed. Base mount off: like STANDARD. Not expandable, not hole mounted. Inches allowed. |
| THROUGH_HOLE      | shape (round / rectangular), diameter or W × H, depth (optional), clearance, flange (optional)                                                          | `{ shape, clearance, flange: { width, height } \| null }`                           | Owner 2026-12-14. Mounted in cabinet face holes only, never on the platen (the API refuses placements). Cut = body + clearance in each dimension; round parts store height = width. Not rail-mounted, not expandable (DB check `components_through_hole`). mm only, so a fine clearance isn't rounded away. The **shape is locked** while the part is in a hole (API and import).                                                                                                                                     |
| TERMINAL_BLOCK    | W × H × D, rail offset (required), snappable                                                                                                            | `{ levels: 1–4, endPlate: { thickness, side: LEFT \| RIGHT, partNumber } \| null }` | Always rail mounted, snappable like every part. Width is along the rail. 4 levels is rare. Optional **end plate** (owner, 2026-12-16): thickness, the side it closes (LEFT = the strip's start, RIGHT = its end) and an optional part number for the bill of materials. Switched on or off per placed strip.                                                                                                                                                                                                          |
| GROUND_TERMINAL   | same as TERMINAL_BLOCK                                                                                                                                  | `{}`                                                                                | Green/yellow PE terminal, **always 1 level**, no colour choice.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| GUTTER            | width, height (optional, 0 = not given)                                                                                                                 | `{ stockLength }` (default 2000 mm)                                                 | Stored as width = duct width, depth = duct height, height = 0. The width is what matters on the platen; height is for 3D.                                                                                                                                                                                                                                                                                                                                                                                             |
| RAIL              | type, code, description only                                                                                                                            | `{ stockLength: 2000 mm }`                                                          | **Built in, exactly one** (see below). TS35 × 7.5: width = 350, depth = 75, height = 0. Mounting holes are ignored.                                                                                                                                                                                                                                                                                                                                                                                                   |

**The DIN rail is built in.** It's a standard size across manufacturers, so the catalog holds exactly one rail: Generic TS35x7.5 (35 × 7.5 mm, 2000 mm stock; `BUILT_IN_RAIL` in `packages/shared`). Migration `builtin_din_rail` adds it to every database. The API refuses to add another rail, turn a part into a rail or the rail into something else, and refuses to delete it. It is always active, and its sizes can't change. The DB backs this up with the unique index `components_one_rail` and the check `components_builtin_rail`. Only its type, code, description and picture can be edited.

Rails and gutters are cut to fit: the length is set on each placement. A placed length over the stock length gets a warning in the editor, not a block.

Field meanings:

- `phases`: 1 or 3, for AC only. `NULL` for DC.
- `rail_edge_offset`: the distance from the component's top edge to the rail's top edge, used for rail snapping.
- `code`: the internal "ID" from the spec. Optional, and unique when set. Manufacturer + part number is unique too; both give a clear 409.
- Rows that are in use (on a platen or in a hole) are **never hard-deleted**. Set `active = false` and the editor hides them from the add list.
- A component's **kind can't change** once it's in use.
- One picture per component (see "Images" in `guidelines/stack.md`).

## Cabinet and component types

Two lookup lists managed on the **Types** page (`/api/types/cabinet-types`, `/api/types/component-types`), `components` permission.

- Name unique, sort order (new ones go last), `active`.
- A type in use can't be deleted (409): deactivate it. Inactive types are hidden from new choices; rows that already have one keep it.
- **Fill colour** (component types only, owner 2026-11-18): optional `fill_color` "#rrggbb" (lower case, check `component_types_fill_color`). In the platen editor the **kind sets the outline and the type sets the fill**; no colour = a light tint of the kind colour. Terminal block housing colours and ground green/yellow still win. A part with a warning is filled with diagonal stripes: its own fill and black or white, whichever contrasts more, with a red outline (owner, 2026-12-16). Captions switch to dark or white text for contrast (`textOn()`). The colour is frozen into release snapshots (`fillColor`), so released drawings keep it. Cabinet types have none (the API refuses one).

## Cable glands (`cable_glands`)

Only `size` (text, e.g. "M20", unique) and `hole_diameter`, plus an optional picture.

- Managed on the **Cable glands** page; editing needs the `components` permission.
- A gland used by any opening can't be deleted (409); deactivate it instead, which hides it from new openings.

## Catalog export / import

`GET /api/catalog/export` (any signed-in user) returns `catalog-YYYY-MM-DD.zip`. It holds `catalog.json` (the `CatalogFile` schema in `packages/shared/src/schemas/catalogFile.ts`, format `cabinet-planner-catalog`, version 1) and `images/<sha256>.<ext>`. The file covers component types, cabinet types, cable glands and components, including inactive rows. The built-in DIN rail is left out. A component is stored as its edit-form input (`componentInputOf()`), with its type given by name.

- **Matching:** rows match on natural keys, never on ids: type name, gland size, and component manufacturer + part number. Changing a key in the source makes the row new on import; it doesn't update the old one.
- **Import:** `POST /api/catalog/import/preview` (`components` permission) runs `diffCatalog()` and marks every row as new, changed (each field with its old and new value), the same, or an error. It keeps the upload in memory for 15 minutes (5 at most). `POST /api/catalog/import/:token` runs the diff again and applies only the ticked rows in one transaction. It answers 409 if the catalog changed in the meantime. Pictures are saved after the transaction commits.
- **Refused rows:** a duplicate in the file, a missing picture, an unknown type, a kind change on a part in use, a shape change on a through-hole part mounted in a hole, switching off expandable on a part placed as a row, or a code that belongs to another part. A component that needs a type new in the file brings that type with it.
- **Nothing is deleted:** a row missing from the file stays as it is.

## Placements

Each placement stores x, y, rotation, an optional length (gutter and rail only), `locked`, an optional `rail_id` (the rail it's snapped to), a tag (-K1…), z-order, and a `snapshot` that is filled on release.

- API: `GET …/cabinets/:id/layout` (platen + placements, drawn from the snapshot once released), `POST …/placements`, `PATCH …/placements/:id`, `DELETE …/placements/:id`, and `POST …/cabinets/:id/layout/changes` (a batch of creates / updates / deletes in one transaction, used by the editor; see `guidelines/platen-editor.md`, "Saving"). Writes need `projects` and a WORKING revision, and the cabinet's platen switched on.
- A new placement goes on top (highest z-order). A rail or gutter without a length gets its stock length; other kinds can't have a length.
- A **locked** placement only accepts unlocking (409 otherwise, delete included).
- `rail_id` (create and patch): a RAIL placement on the same platen, only for rail-mounted parts, and the part's rotation must match the rail's (400 otherwise). Moving, turning or resizing a rail updates the parts on it in the same transaction (`withPatch()` in `packages/shared/src/layout.ts`). Deleting a rail sets its parts' `rail_id` to NULL (FK `ON DELETE SET NULL`).

- **Terminal strips** (migration `terminal_strips`): `count` (1–200, default 1), `color` (enum `TerminalColor`, NULL for other kinds, LIGHT_GREY by default for terminal blocks), `group_label`, `bridged_levels` (int[] of 1–4). DB check `placements_strip`. The API allows a count > 1 only for TERMINAL_BLOCK / GROUND_TERMINAL, the other three only for TERMINAL_BLOCK, and bridged levels only up to the terminal's level count (400 otherwise). A new revision copies them. See `guidelines/platen-editor.md`.
  - `end_plate` (boolean, migration `terminal_end_plate`): the strip ends with its catalog end plate. Only terminal blocks: DB check `placements_end_plate` (a plate needs a colour, which only terminal blocks have), and the API refuses switching it on for a terminal with no plate in the catalog. New TERMINAL_BLOCK strips start with it on when the part has a plate. A new revision copies it.

## Confirmed decisions

- [x] A project has several machines; each machine has its own drawing, and `quantity` covers identical copies.
- [x] The default platen is 50 mm smaller in **both** height and width.
- [x] Rail edge offset is measured from the component's top edge to the rail's **top edge**, not its centre line.
- [x] Revisions are numeric, starting at 1: 1…999, shown zero-padded to 3 digits ("Rev 001", "Rev 007").
- [x] Fuse attributes describe the fuse holder and fuse as one catalog item.
