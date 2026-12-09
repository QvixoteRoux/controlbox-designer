import { z } from "zod";
import { HexColor } from "./common.js";
import { CreateCatalogTypeInput } from "./component.js";
import { CreateCableGlandInput } from "./gland.js";

// Catalog export / import (projectnotes/plans/2026-12-04-catalog-export-import.md).
// The ZIP holds `catalog.json` (CatalogFile) and `images/<sha256>.<ext>`. Rows carry no
// database ids: each table is matched on its natural key (type name, gland size, component
// manufacturer + part number). Lengths are integers in 0.1 mm, as everywhere else.

export const CATALOG_FILE_FORMAT = "cabinet-planner-catalog";
/** Raise when the file's shape changes, and convert older files on import. */
export const CATALOG_FILE_VERSION = 1;
/** Name of the JSON file inside the ZIP. */
export const CATALOG_JSON = "catalog.json";
/** Folder of the pictures inside the ZIP. */
export const CATALOG_IMAGES_DIR = "images/";

/** A picture in the ZIP, named by the SHA-256 of its bytes: `images/<name>`. */
export const CatalogImageName = z
  .string()
  .regex(/^[0-9a-f]{64}\.(png|jpg|webp)$/, "Not a picture name from a catalog export");
export type CatalogImageName = z.infer<typeof CatalogImageName>;

const SortOrder = z.number().int().min(0).max(9999);

export const CatalogFileComponentType = z.strictObject({
  name: CreateCatalogTypeInput.shape.name,
  sortOrder: SortOrder,
  active: z.boolean(),
  fillColor: HexColor.nullable(),
});
export type CatalogFileComponentType = z.infer<typeof CatalogFileComponentType>;

export const CatalogFileCabinetType = z.strictObject({
  name: CreateCatalogTypeInput.shape.name,
  sortOrder: SortOrder,
  active: z.boolean(),
});
export type CatalogFileCabinetType = z.infer<typeof CatalogFileCabinetType>;

export const CatalogFileGland = z.strictObject({
  size: CreateCableGlandInput.shape.size,
  holeDiameter: CreateCableGlandInput.shape.holeDiameter,
  active: z.boolean(),
  image: CatalogImageName.nullable(),
});
export type CatalogFileGland = z.infer<typeof CatalogFileGland>;

/**
 * A component as the file holds it: its ComponentInput (kind-specific fields, as the edit
 * form sends them) without `typeId`, plus its type by name and its picture. Only the key
 * fields are checked here; the rest is checked row by row (`readCatalogComponent`), so one bad
 * row shows as an error in the preview instead of refusing the whole file.
 */
export const CatalogFileComponent = z.looseObject({
  kind: z.string(),
  manufacturer: z.string(),
  partNumber: z.string(),
  type: CreateCatalogTypeInput.shape.name.nullable(),
  image: CatalogImageName.nullable(),
});
export type CatalogFileComponent = z.infer<typeof CatalogFileComponent>;

/** `catalog.json`. */
export const CatalogFile = z.strictObject({
  format: z.literal(CATALOG_FILE_FORMAT, "Not a Cabinet Planner catalog file"),
  version: z
    .number()
    .int()
    .refine(
      (v) => v === CATALOG_FILE_VERSION,
      "This catalog file comes from another version of Cabinet Planner",
    ),
  exportedAt: z.iso.datetime(),
  componentTypes: z.array(CatalogFileComponentType),
  cabinetTypes: z.array(CatalogFileCabinetType),
  cableGlands: z.array(CatalogFileGland),
  components: z.array(CatalogFileComponent),
});
export type CatalogFile = z.infer<typeof CatalogFile>;

// ── Import preview and apply ──

export const CATALOG_TABLES = [
  "componentTypes",
  "cabinetTypes",
  "cableGlands",
  "components",
] as const;
export type CatalogTable = (typeof CATALOG_TABLES)[number];

export const CatalogRowStatus = z.enum(["new", "changed", "same", "error"]);
export type CatalogRowStatus = z.infer<typeof CatalogRowStatus>;

/** One field that differs between the database and the file ("attributes.base.width"…). */
export const CatalogFieldChange = z.object({
  field: z.string(),
  from: z.json(),
  to: z.json(),
});
export type CatalogFieldChange = z.infer<typeof CatalogFieldChange>;

export const CatalogRowDiff = z.object({
  /** Position of the row in the file's array for its table: what the apply request sends. */
  index: z.number().int().nonnegative(),
  /** What to show for the row: type name, gland size, "manufacturer partNumber". */
  label: z.string(),
  status: CatalogRowStatus,
  /** For `changed`: what applying the row changes. */
  changes: z.array(CatalogFieldChange),
  /** For `error`: why the row can't be imported. */
  errors: z.array(z.string()),
  /** Component types (by name) that are new in this file and must be applied with this row. */
  requires: z.array(z.string()),
});
export type CatalogRowDiff = z.infer<typeof CatalogRowDiff>;

export const CatalogDiff = z.object({
  componentTypes: z.array(CatalogRowDiff),
  cabinetTypes: z.array(CatalogRowDiff),
  cableGlands: z.array(CatalogRowDiff),
  components: z.array(CatalogRowDiff),
});
export type CatalogDiff = z.infer<typeof CatalogDiff>;

/** POST /api/catalog/import/preview. */
export const CatalogImportPreview = CatalogDiff.extend({
  /** Names the upload for the apply request; valid for a short while. */
  token: z.string(),
  exportedAt: z.iso.datetime(),
});
export type CatalogImportPreview = z.infer<typeof CatalogImportPreview>;

const Indexes = z.array(z.number().int().nonnegative()).default([]);

/** POST /api/catalog/import/:token: the rows (file positions) to apply, per table. */
export const CatalogImportSelection = z.strictObject({
  componentTypes: Indexes,
  cabinetTypes: Indexes,
  cableGlands: Indexes,
  components: Indexes,
});
export type CatalogImportSelection = z.infer<typeof CatalogImportSelection>;

const Count = z.number().int().nonnegative();
const Counts = z.object({
  componentTypes: Count,
  cabinetTypes: Count,
  cableGlands: Count,
  components: Count,
});

export const CatalogImportResult = z.object({
  added: Counts,
  updated: Counts,
  imagesSaved: z.number().int().nonnegative(),
  /** Things that didn't work out but didn't stop the import (e.g. a picture that failed to save). */
  problems: z.array(z.string()),
});
export type CatalogImportResult = z.infer<typeof CatalogImportResult>;
