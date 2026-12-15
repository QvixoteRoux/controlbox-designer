# Open items

Things to decide, build or check. Move an item to [progress.md](progress.md) (done) or [decisions.md](decisions.md) (decided) when it's settled.

## To decide

- **End plates for terminal strips:** usually one per strip or group, vendor-specific (e.g. Weidmüller WAP 2.5-10, 1.5 mm). Per-strip switch with a thickness in the catalog, or a separate catalog part?
- **Arrow-key nudges and rows:** dragging moves a part's whole row on a rail; nudging only moves the selection. Should nudges move the row too?
- **Stacking as a tower:** parts mounted on top of each other aren't modelled. "Stackable" is reserved for it.

- **Bottom plate size:** 70% of the bottom face with 10 mm corners is a placeholder. Replace it with real measurements (per cabinet type or vendor?) when they're known.

## To build

- **Bill of materials:** bridges (cross-connectors) are drawn but not listed as parts; end plates and end brackets likewise.
- **Picture cropping and resizing** (owner, 2026-12-14: probably, not now): pictures are stored exactly as uploaded today; no editing anywhere.
- **Arrays of through-hole parts** (owner, 2026-12-14: later): rows of pushbuttons or pilot lights placed in one go, like gland arrays.
- **"Source code" link** in the deployed app (footer or About page), as the AGPL asks for users reached over the network.

## To check in the browser

Built on 2026-11-18 and covered by tests, but not yet looked at:

- [ ] Rail and gutter captions with the cut length
- [ ] An expandable part with a count
- [ ] Type fill colours, especially dark ones
- [ ] Collapsing and searching the part list groups
- [ ] Dimensions with several rails, including labels close together
- [x] Export: Letter pages (checked by the owner 2026-11-18)
- [ ] Export: Full size PNG
- [x] A relay with its base (checked by the owner 2026-11-18)
- [x] Copy / paste (checked by the owner 2026-11-18)
- [ ] Copy / paste of a rail with its parts
- [ ] Wire space zones and warnings
- [ ] Middle-drag moving a single part out of a row
- [x] Side labels on all six face views and the platen (checked by the owner 2026-11-19)
- [x] Bottom plate (checked by the owner 2026-11-20)
- [ ] Through-hole parts: catalog form, picking one for a round and a rectangular hole, the dashed flange and its warnings (built 2026-12-15)
- [ ] Safety controller kind as an expandable row (built 2026-12-14)
- [ ] Centre on rail button, including a relay on a base (built 2026-12-14)

## Before production

- **Deployed on Dokploy** (2026-12-04, owner): image builds, app up behind a domain, admin seeded, login works.
- **Not yet tried for real:** uploading and showing a picture through SeaweedFS, unless the owner did it on the Dokploy install (the S3 store is only tested against a fake S3); the Linux and Windows guides on a clean machine.

- Login rate limiting (noted in `guidelines/permissions.md`).
- Cleanup of orphaned image files (files are never deleted today).
