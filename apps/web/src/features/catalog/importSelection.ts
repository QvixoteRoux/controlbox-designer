import {
  CATALOG_TABLES,
  type CatalogFieldChange,
  type CatalogImportPreview,
  type CatalogImportSelection,
  type CatalogTable,
} from "@cabinet-planner/shared";
import { formatMm } from "../../lib/format";

// The import dialog's choices: which rows are ticked, and how a change reads.

/** One value per table. */
function perTable<T>(value: (table: CatalogTable) => T): Record<CatalogTable, T> {
  return {
    componentTypes: value("componentTypes"),
    cabinetTypes: value("cabinetTypes"),
    cableGlands: value("cableGlands"),
    components: value("components"),
  };
}

/** Ticked rows, by table. */
export type Ticked = Record<CatalogTable, ReadonlySet<number>>;

/** New rows are ticked; changed ones aren't (what's in the catalog stays unless chosen). */
export function defaultTicked(preview: CatalogImportPreview): Ticked {
  return perTable((t) => new Set(preview[t].filter((r) => r.status === "new").map((r) => r.index)));
}

const typeIndex = (preview: CatalogImportPreview, name: string) =>
  preview.componentTypes.find((r) => r.label === name)?.index;

/**
 * Ticks or unticks rows. A component brings the new types it needs; unticking a new type
 * unticks the components that need it.
 */
export function tick(
  preview: CatalogImportPreview,
  ticked: Ticked,
  table: CatalogTable,
  indexes: number[],
  on: boolean,
): Ticked {
  const next = perTable((t) => new Set(ticked[t]));
  for (const index of indexes) {
    if (on) next[table].add(index);
    else next[table].delete(index);
    if (table === "components" && on) {
      for (const name of preview.components[index]?.requires ?? []) {
        const t = typeIndex(preview, name);
        if (t !== undefined) next.componentTypes.add(t);
      }
    }
    if (table === "componentTypes" && !on) {
      const name = preview.componentTypes[index]?.label;
      for (const c of preview.components) {
        if (name !== undefined && c.requires.includes(name)) next.components.delete(c.index);
      }
    }
  }
  return next;
}

export const selectionOf = (ticked: Ticked): CatalogImportSelection =>
  perTable((t) => [...ticked[t]].sort((a, b) => a - b));

export const tickedCount = (ticked: Ticked) =>
  CATALOG_TABLES.reduce((n, t) => n + ticked[t].size, 0);

/** Fields held in 0.1 mm, shown in mm. */
const LENGTHS = new Set([
  "height",
  "width",
  "depth",
  "railEdgeOffset",
  "holeDiameter",
  "attributes.stockLength",
  "attributes.mountedDepth",
  "attributes.base.width",
  "attributes.base.height",
  "attributes.base.depth",
]);

const NAMES: Record<string, string> = {
  partNumber: "part number",
  inputVoltage: "input voltage",
  railMount: "rail mount",
  railEdgeOffset: "rail offset",
  holeDiameter: "hole diameter",
  sortOrder: "sort order",
  fillColor: "fill colour",
  type: "type",
  image: "picture",
  "attributes.stockLength": "stock length",
  "attributes.mountedDepth": "mounted depth",
  "attributes.baseMount": "base mount",
  "attributes.levels": "levels",
  "attributes.amperage": "amperage",
  "attributes.poles": "poles",
};

/** "rail offset", "base width"… */
export const fieldName = (field: string) =>
  NAMES[field] ?? field.replace(/^attributes\./, "").replace(/\./g, " ");

/** One side of a change as text: lengths in mm, yes / no, "none" for empty. */
export function fieldValue(field: string, value: CatalogFieldChange["from"]): string {
  if (value === null || value === "") return "none";
  if (field === "image") return "a picture";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number" && LENGTHS.has(field)) return formatMm(value);
  if (typeof value === "string" || typeof value === "number") return String(value);
  return JSON.stringify(value);
}

/** "width: 99.9 mm → 45 mm"; a picture swapped for another reads "picture: replaced". */
export function changeText(c: CatalogFieldChange) {
  if (c.field === "image" && c.from !== null && c.to !== null) return "picture: replaced";
  return `${fieldName(c.field)}: ${fieldValue(c.field, c.from)} → ${fieldValue(c.field, c.to)}`;
}
