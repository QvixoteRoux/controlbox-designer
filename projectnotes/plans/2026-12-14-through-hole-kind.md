# Plan: Through-hole kind (2026-12-14)

Status: done (2026-12-15); approved by the owner 2026-12-14.

Parts that mount in a hole in a cabinet face, not on the platen (pushbuttons, pilot lights, connectors, HMIs, fans). Picking one for a hole sets the hole's size.

Owner choices (2026-12-14):

- **Shapes:** round and rectangular. Rectangular holes can hold a part too (new).
- **Sizes:** body size (diameter, or width × height) + **clearance** (total added to each dimension) = the cut. Optional **flange**: the part outside the cabinet, larger than the hole (an HMI's front frame), centred on the hole. Optional depth behind the panel.
- **Only through-hole parts** go in holes from now on. Holes that already hold a Standard / Safety / Fuse part keep it and their typed size.
- **Hole size comes live from the catalog** (like cable glands); frozen on release.
- Listed after Relay.

## Steps

1. **Shared + DB:** `THROUGH_HOLE` kind and its input; `holeCut()` / `flangeOf()` helpers; opening schemas (a hole with a through-hole part has no own size); `openingWarnings()` checks flanges (overlap with other openings and flanges, past the face edge). Migration: enum value, rewritten `cabinet_openings_shape`.
2. **API:** openings take through-hole parts (matching shape, active when chosen); shape locked while in use; placements refuse the kind; release snapshots freeze cut and flange; export / import.
3. **Web:** catalog form fields; opening form part picker with the cut read-only; dashed flange on the face drawing; hidden from the platen part list.
4. **Docs:** guidelines (proposed first), CHANGELOG, notes.

Later: arrays of through-hole parts (rows of pushbuttons), like gland arrays.
