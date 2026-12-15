import type { z } from "zod";
import type {
  CatalogDiff,
  CatalogFieldChange,
  CatalogFile,
  CatalogFileComponent,
  CatalogImportSelection,
  CatalogRowDiff,
  CatalogTable,
} from "./schemas/catalogFile.js";
import {
  CATALOG_TABLES,
  CatalogFileComponent as ComponentEntrySchema,
} from "./schemas/catalogFile.js";
import { ComponentInput, componentInputOf, type ComponentRow } from "./schemas/component.js";

// Catalog export / import: turning catalog rows into file entries and comparing a file with the
// database. Pure: the API reads the database and the ZIP, these decide what an import would do.

/** Matches a component in the file with one in the database. */
export const componentKey = (c: { manufacturer: string; partNumber: string }) =>
  JSON.stringify([c.manufacturer, c.partNumber]);

export const componentLabel = (c: { manufacturer: string; partNumber: string }) =>
  `${c.manufacturer} ${c.partNumber}`;

/** A catalog row as the file holds it: its input without `typeId`, its type name and picture. */
export function catalogComponentEntry(
  row: ComponentRow,
  type: string | null,
  image: string | null,
): CatalogFileComponent {
  const { typeId: _, ...input } = componentInputOf(row);
  return { ...input, type, image } as CatalogFileComponent;
}

export type CatalogComponentRead =
  | { ok: true; input: ComponentInput; type: string | null; image: string | null }
  | { ok: false; errors: string[] };

/**
 * Checks a component entry of the file with the same rules as the edit form. `input.typeId` is
 * null: the caller resolves `type` (a name) to an id.
 */
export function readCatalogComponent(entry: unknown): CatalogComponentRead {
  const head = ComponentEntrySchema.safeParse(entry);
  if (!head.success) return { ok: false, errors: issues(head.error) };
  const { type, image, ...rest } = head.data;
  if (rest.kind === "RAIL") {
    return { ok: false, errors: ["The DIN rail is built in, so it isn't imported"] };
  }
  const input = ComponentInput.safeParse({ ...rest, typeId: null });
  if (!input.success) return { ok: false, errors: issues(input.error) };
  return { ok: true, input: input.data, type, image };
}

function issues(error: z.ZodError): string[] {
  return error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message));
}

/** Leaf values of a JSON object by dotted path ("attributes.base.width"). Arrays are leaves. */
export function flattenFields(value: unknown, prefix = "", out = new Map<string, unknown>()) {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value))
      flattenFields(v, prefix ? `${prefix}.${k}` : k, out);
  } else if (prefix) {
    out.set(prefix, value === undefined ? null : value);
  }
  return out;
}

/** The fields that differ between two entries, in the order the new entry lists them. */
export function fieldChanges(from: object, to: object, skip: string[] = []): CatalogFieldChange[] {
  const a = flattenFields(from);
  const b = flattenFields(to);
  const fields = [...new Set([...b.keys(), ...a.keys()])].filter((f) => !skip.includes(f));
  return fields
    .filter((f) => JSON.stringify(a.get(f) ?? null) !== JSON.stringify(b.get(f) ?? null))
    .map((field) => ({
      field,
      from: (a.get(field) ?? null) as CatalogFieldChange["from"],
      to: (b.get(field) ?? null) as CatalogFieldChange["to"],
    }));
}

export interface CatalogDiffOptions {
  /** Components (by `componentKey`) that placements or openings use: their kind can't change. */
  componentsInUse: ReadonlySet<string>;
  /**
   * Expandable components placed as a row of more than one module in a working revision: they
   * can't stop being expandable (the edit form refuses it too).
   */
  componentsInRows?: ReadonlySet<string>;
  /** Pictures present in the ZIP (`images/` names). */
  images: ReadonlySet<string>;
}

const row = (index: number, label: string): CatalogRowDiff => ({
  index,
  label,
  status: "new",
  changes: [],
  errors: [],
  requires: [],
});

function settle(r: CatalogRowDiff, current: object | undefined, next: object, skip: string[] = []) {
  if (r.errors.length) r.status = "error";
  else if (!current) r.status = "new";
  else {
    r.changes = fieldChanges(current, next, skip);
    r.status = r.changes.length ? "changed" : "same";
  }
  return r;
}

function missingImage(r: CatalogRowDiff, image: string | null, images: ReadonlySet<string>) {
  if (image !== null && !images.has(image)) r.errors.push("Its picture is missing from the file");
}

/**
 * What importing `file` would do to a catalog that exports as `current`. Rows are matched on
 * their natural keys; nothing in `current` that the file leaves out is touched.
 */
export function diffCatalog(
  file: CatalogFile,
  current: CatalogFile,
  { componentsInUse, componentsInRows = new Set(), images }: CatalogDiffOptions,
): CatalogDiff {
  const seen = <T>(keyOf: (x: T) => string) => {
    const keys = new Set<string>();
    return (r: CatalogRowDiff, x: T) => {
      const key = keyOf(x);
      if (keys.has(key)) r.errors.push("Appears more than once in the file");
      keys.add(key);
    };
  };

  // Component types
  const currentComponentTypes = new Map(current.componentTypes.map((t) => [t.name, t]));
  const onceComponentType = seen((t: { name: string }) => t.name);
  const componentTypes = file.componentTypes.map((t, i) => {
    const r = row(i, t.name);
    onceComponentType(r, t);
    return settle(r, currentComponentTypes.get(t.name), t, ["name"]);
  });

  // Cabinet types
  const currentCabinetTypes = new Map(current.cabinetTypes.map((t) => [t.name, t]));
  const onceCabinetType = seen((t: { name: string }) => t.name);
  const cabinetTypes = file.cabinetTypes.map((t, i) => {
    const r = row(i, t.name);
    onceCabinetType(r, t);
    return settle(r, currentCabinetTypes.get(t.name), t, ["name"]);
  });

  // Cable glands
  const currentGlands = new Map(current.cableGlands.map((g) => [g.size, g]));
  const onceGland = seen((g: { size: string }) => g.size);
  const cableGlands = file.cableGlands.map((g, i) => {
    const r = row(i, g.size);
    onceGland(r, g);
    missingImage(r, g.image, images);
    return settle(r, currentGlands.get(g.size), g, ["size"]);
  });

  // Components
  const newTypes = new Set(
    componentTypes.filter((r) => r.status === "new").map((r) => file.componentTypes[r.index]!.name),
  );
  const currentComponents = new Map<string, CatalogFileComponent>();
  const codeOwner = new Map<string, string>();
  for (const c of current.components) {
    const read = readCatalogComponent(c);
    const key = componentKey(c);
    currentComponents.set(key, read.ok ? normalized(read) : c);
    if (read.ok && read.input.kind !== "RAIL" && read.input.code) {
      codeOwner.set(read.input.code, key);
    }
  }
  const onceComponent = seen(componentKey);
  const fileCodes = new Set<string>();
  const components = file.components.map((c, i) => {
    const key = componentKey(c);
    const r = row(i, componentLabel(c));
    onceComponent(r, c);
    const read = readCatalogComponent(c);
    if (!read.ok) {
      r.errors.push(...read.errors);
      return settle(r, undefined, c);
    }
    const next = normalized(read);
    const existing = currentComponents.get(key);
    missingImage(r, read.image, images);
    if (read.type !== null && !currentComponentTypes.has(read.type)) {
      if (newTypes.has(read.type)) r.requires.push(read.type);
      else r.errors.push(`Its type "${read.type}" is in neither this catalog nor the file`);
    }
    if (existing && existing.kind !== next.kind && componentsInUse.has(key)) {
      r.errors.push("It's in use, so its kind can't change");
    }
    const holeShape = (c: object | undefined) =>
      (c as { attributes?: { shape?: unknown } } | undefined)?.attributes?.shape;
    if (
      existing?.kind === "THROUGH_HOLE" &&
      next.kind === "THROUGH_HOLE" &&
      holeShape(existing) !== holeShape(next) &&
      componentsInUse.has(key)
    ) {
      r.errors.push("It's mounted in a hole, so its shape can't change");
    }
    const expandable = (c: object | undefined) =>
      (c as { expandable?: unknown } | undefined)?.expandable === true;
    if (expandable(existing) && !expandable(next) && componentsInRows.has(key)) {
      r.errors.push(
        "Working revisions place it as a row of several modules, so it must stay expandable",
      );
    }
    const code = read.input.kind === "RAIL" ? null : read.input.code;
    if (code) {
      const owner = codeOwner.get(code);
      if (owner !== undefined && owner !== key) {
        const [m, p] = JSON.parse(owner) as [string, string];
        r.errors.push(
          `Its code "${code}" belongs to ${componentLabel({ manufacturer: m, partNumber: p })}`,
        );
      } else if (fileCodes.has(code)) {
        r.errors.push(`Its code "${code}" appears more than once in the file`);
      }
      fileCodes.add(code);
    }
    return settle(r, existing, next);
  });

  return { componentTypes, cabinetTypes, cableGlands, components };
}

/** A checked component as a file entry, with every default filled in, for comparing. */
function normalized(read: Extract<CatalogComponentRead, { ok: true }>): CatalogFileComponent {
  const { typeId: _, ...input } = read.input;
  return { ...input, type: read.type, image: read.image } as CatalogFileComponent;
}

/**
 * Problems with an apply request: rows that aren't new or changed, and components whose new
 * type isn't applied with them. Empty when the selection can be applied.
 */
export function checkCatalogSelection(
  diff: CatalogDiff,
  file: CatalogFile,
  selection: CatalogImportSelection,
): string[] {
  const problems: string[] = [];
  for (const table of CATALOG_TABLES) {
    for (const index of selection[table]) {
      const r = diff[table][index];
      if (!r) problems.push(`${tableLabel[table]}: there's no row ${index} in the file`);
      else if (r.status !== "new" && r.status !== "changed") {
        problems.push(`${tableLabel[table]}: ${r.label} can't be applied (${r.status})`);
      }
    }
  }
  const typesApplied = new Set(selection.componentTypes.map((i) => file.componentTypes[i]?.name));
  for (const index of selection.components) {
    for (const type of diff.components[index]?.requires ?? []) {
      if (!typesApplied.has(type)) {
        problems.push(`Components: ${diff.components[index]!.label} needs the new type "${type}"`);
      }
    }
  }
  return problems;
}

export const tableLabel: Record<CatalogTable, string> = {
  componentTypes: "Component types",
  cabinetTypes: "Cabinet types",
  cableGlands: "Cable glands",
  components: "Components",
};
