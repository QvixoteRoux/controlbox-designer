# Plan: catalog export / import (2026-12-04)

Status: done (2026-12-14). Steps 1 (`7548639`), 2 (`1411e77`), 3 (`d619f94`) and 4 built; tested by the owner locally and on Dokploy (new rows, changed text, pictures).

Move the component catalog between installs (e.g. local dev → Dokploy) or keep a backup of it.

Owner choices (2026-12-04): **one ZIP with JSON and pictures**, **the whole catalog**, **import shows a preview, then the owner chooses** what to apply.

## The file

`catalog-YYYY-MM-DD.zip`:

- `catalog.json`: `{ format: "cabinet-planner-catalog", version: 1, exportedAt, componentTypes[], cabinetTypes[], cableGlands[], components[] }`.
- `images/<sha256>.<png|jpg|webp>`: each picture once, named by its content hash. Rows point at it by that name.

Rows carry **no database ids**, since ids differ between installs. Each table is matched on its natural key:

| Table           | Matched on                    | References                              |
| --------------- | ----------------------------- | --------------------------------------- |
| Component types | `name`                        | –                                       |
| Cabinet types   | `name`                        | –                                       |
| Cable glands    | `size`                        | picture                                 |
| Components      | `manufacturer` + `partNumber` | component type by name, picture by hash |

- Lengths stay integers in 0.1 mm (rule 1). Attributes are the same per-kind JSON as in the database.
- Inactive rows are exported too, with `active: false`.
- The built-in DIN rail is left out, since every install has it.
- The shape is a Zod schema `CatalogFile` in `packages/shared` (rule 5); each component's attributes are checked with the existing per-kind `ComponentInput`.
- `version` lets a later file format convert older files. A file with an unknown version is refused.

## API

All under `/api/catalog`. Export is a read: any signed-in user. Import writes: `components` permission (same as the catalog pages; rule 4).

1. `GET /export`: streams the ZIP.
2. `POST /import/preview` (body: the ZIP, `application/zip`, cap 200 MB): unpacks it, validates it, compares it with the database, and returns:
   - per table: **new**, **changed** (with the field-by-field differences, pictures compared by hash), **same**, and **errors** (rows that can't be imported, with the reason);
   - a `token`. The unpacked upload is kept in memory for 15 minutes under that token. The app runs as a single container, so memory is enough.
3. `POST /import/:token` (JSON: the keys of the new and changed rows to apply): re-checks against the current database, then applies everything in **one transaction**. Answers with counts.

Rules for applying:

- **Nothing is ever deleted** (rule 7). Rows missing from the file are left alone. A row with `active: false` in the file deactivates an existing one only if that change is ticked.
- Changed rows go through the same checks as the edit form: a component in use can't change kind (409 today) → shown as an error row in the preview.
- A component type the file refers to but the database doesn't have, and that isn't ticked, makes its components error rows.
- The `code` field is unique: a file row whose code belongs to a different existing component is an error row.
- Pictures: saved to the image store (local folder or S3) with the usual keys (`components/<id>-<uuid>.ext`) **after** the transaction commits, since new rows need their ids. A picture that fails to save is reported; the row keeps its old picture. Old picture files are never deleted (released snapshots may use them).
- Released revisions are untouched: their snapshots are frozen.

Built in step 2, beyond the above:

- A part placed as a row of several modules in a working revision can't stop being expandable (the edit form's rule): an error row.
- Imported components may keep an inactive type (it's a copy); the edit form only refuses inactive types as a new choice.
- A picture in the ZIP whose bytes don't match its name, or that isn't a PNG / JPEG / WebP, is left out; rows using it show "picture missing".
- Apply answers 409 when the catalog changed since the preview so that a selected row is no longer new or changed, and 410 for an unknown or expired token.

## Web

Catalog page: **Export** and **Import…** buttons (Import only with the `components` permission).

Import dialog:

- Pick the ZIP → preview grouped by table, then **New / Changed / Same / Errors** with counts.
- Each new or changed row has a checkbox. **New: ticked** by default. **Changed: unticked** (keep what's there) by default, with "Tick all" per group. A changed row expands to show old → new per field, lengths in mm.
- **Apply** → summary (added, updated, pictures saved, problems).

## Dependency

ZIP reading and writing needs one library: **`fflate`** (small, no dependencies, MIT). It's an addition, not a swap of the fixed stack, but it's named here for the OK.

## Steps (one commit each, pausing after each)

1. Shared: `CatalogFile` schema, natural-key helpers, the diff function (pure, unit-tested).
2. API: export, preview, apply, with tests (round trip: export → import into an empty DB → export again gives the same JSON; preview kinds; in-use kind change; code clash; permissions).
3. Web: buttons and the import dialog.
4. Notes, `CHANGELOG.md`, README Features; a `guidelines/data-model.md` paragraph on the file format (proposed first).

No database schema change.

## Open questions

- Should the export also offer **components only** (no types / glands / cabinet types)? Not planned: the whole catalog is small.
- Spreadsheet (CSV/XLSX) for bulk editing: not in this plan; could come later on top of the same diff and apply.
