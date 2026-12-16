# Plan: End plates for terminal strips (2026-12-16)

Status: done (2026-12-16); approved and checked in the browser by the owner.

A terminal strip usually ends with an end plate (vendor-specific, e.g. Weidmüller WAP 2.5-10, 1.5 mm) that closes the open side of the last terminal. It takes rail length, so it counts for snapping, butting and rail-end warnings.

Owner choices (2026-12-16):

- The **catalog terminal block** says whether it takes an end plate: **thickness**, **side** (left or right, not both) and an optional **part number** (for the bill of materials later).
- **Each placed strip** (one placement = one group) has an **End plate** switch.
- Terminal blocks only; ground terminals stay as they are.
- A new strip of a terminal with an end plate starts with the switch **on**. Strips already placed keep no plate.

## Rules

- **Side** is along the strip at 0°: left = the strip's start, right = its end. On a vertical rail (strips grow downwards) left is the top and right is the bottom.
- The strip's length along the rail = count × pitch + the plate's thickness when the switch is on and the catalog part has a plate. The placement's x / y stays the top-left of the whole box, plate included (`guidelines/units-and-coordinates.md`).
- Switching the plate on or off keeps the **terminals** where they are: a left plate grows out to the left (the box's x moves), a right plate to the right. It may then overlap a neighbour, which shows as a warning like any overlap. Changing the count keeps the strip's start end where it is, as today.
- Drawn as a thin bar across the strip on its side, in the terminal's colour with a darker edge, over the full height of the terminals. The properties panel shows the plate's thickness and part number.
- Catalog edits to the plate (thickness, side, removed) follow the usual rule: working revisions see the live catalog, released ones their snapshot (the attributes are already frozen). A strip whose switch is on but whose part no longer has a plate is drawn without one.
- Catalog export / import carries the plate with the other attributes; no file format change.

## Steps

1. **Shared + DB:** `TerminalBlockAttributes` gains `endPlate: { thickness, side: LEFT | RIGHT, partNumber } | null` (default null, JSON, no catalog migration). Placements get `end_plate` (boolean, default false; migration `terminal_end_plate`). Only TERMINAL_BLOCK placements may have it on; the API enforces that, since a database check can't see the component's kind. `footprint()`, `lengthAlongRail()` and the snapping / butting / rail-end helpers count the plate. Tests.
2. **API:** placements (create, update, layout changes batch) take `endPlate`; refused on other kinds; new TERMINAL_BLOCK strips default to on when the part has a plate. Revision copy and paste carry it (the bug from 2026-11-17 was exactly this kind of field being dropped). Tests.
3. **Web:** catalog form (End plate switch, thickness in mm, Left / Right, part number); properties panel switch and plate info; drawing of the plate; switching keeps the terminals in place; undo / redo and copy / paste. Owner checks in the browser.
4. **Docs:** guidelines (`data-model.md` kind row, `platen-editor.md` strips section, proposed first), CHANGELOG, notes; the open item in `open.md` and `platen-editor.md` closes.

Later (not in this plan): end plates and bridges in a bill of materials.
