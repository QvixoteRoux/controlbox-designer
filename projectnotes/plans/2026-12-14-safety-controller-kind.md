# Plan: Safety controller kind (2026-12-14)

Status: done (2026-12-15).

Safety controllers (PNOZmulti, Flexi Soft…) get their own kind, `SAFETY_CONTROLLER`, so they have their own colour and their own branch in the editor's part list.

- **Database:** migration adds `SAFETY_CONTROLLER` to `ComponentKind` with `ADD VALUE … AFTER 'SAFETY'` (the catalog is sorted by kind). The expandable check in `constraints.sql` takes it too.
- **Shared:** kind enum, its branch in `ComponentInput`, `componentColumns()`, `componentInputOf()`.
- **Web:** label "Safety controller", the Safety form fields, outline colour **grape**.
- **Owner defaults (2026-12-14):** same fields as Safety; expandable (controller + expansion modules as one row); not hole-mountable.
- Released revisions unchanged. Catalog file stays version 1: deploy the update before importing a ZIP that has the new kind.
- Existing mislabeled parts: change their kind in the edit form (only while not in use).
