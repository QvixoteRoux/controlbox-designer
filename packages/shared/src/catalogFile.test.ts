import { describe, expect, it } from "vitest";
import {
  catalogComponentEntry,
  checkCatalogSelection,
  componentKey,
  diffCatalog,
  fieldChanges,
  readCatalogComponent,
} from "./catalogFile.js";
import { CATALOG_FILE_FORMAT, CATALOG_FILE_VERSION, CatalogFile } from "./schemas/catalogFile.js";
import { ComponentInput, componentColumns, componentInputOf } from "./schemas/component.js";

const identity = { typeId: 7, manufacturer: "Acme", partNumber: "X-1", code: "C1" };
const box = { height: 900, width: 520, depth: 600 };

/** One input of every kind, as the edit form would send it. */
const inputs: Record<string, object> = {
  standard: {
    kind: "STANDARD",
    ...identity,
    ...box,
    railMount: true,
    railEdgeOffset: 225,
    phases: 3,
  },
  safety: { kind: "SAFETY", ...identity, ...box, expandable: true, active: false },
  safetyController: {
    kind: "SAFETY_CONTROLLER",
    ...identity,
    ...box,
    railMount: true,
    railEdgeOffset: 0,
    expandable: true,
  },
  pushbutton: {
    kind: "THROUGH_HOLE",
    ...identity,
    width: 220,
    inputVoltage: "24 V DC",
    attributes: { shape: "ROUND", clearance: 5, flange: { width: 300 } },
  },
  hmi: {
    kind: "THROUGH_HOLE",
    ...identity,
    width: 1000,
    height: 800,
    depth: 600,
    attributes: { shape: "RECT", clearance: 10, flange: { width: 1200, height: 1000 } },
  },
  fuse: { kind: "FUSE", ...identity, ...box, attributes: { amperage: 6.3, poles: 2 } },
  relayOnBase: {
    kind: "RELAY",
    ...identity,
    height: 280,
    width: 130,
    depth: 360,
    railMount: true,
    railEdgeOffset: 100,
    attributes: {
      baseMount: true,
      base: { manufacturer: "Acme", partNumber: "B-1", width: 160, height: 750, depth: 600 },
      mountedDepth: 800,
    },
  },
  relayAlone: {
    kind: "RELAY",
    ...identity,
    ...box,
    railMount: true,
    railEdgeOffset: 40,
    attributes: { baseMount: false },
  },
  terminalBlock: {
    kind: "TERMINAL_BLOCK",
    ...identity,
    ...box,
    railEdgeOffset: 300,
    attributes: { levels: 3 },
  },
  groundTerminal: { kind: "GROUND_TERMINAL", ...identity, ...box, railEdgeOffset: 300 },
  gutter: {
    kind: "GUTTER",
    ...identity,
    width: 600,
    depth: 800,
    attributes: { stockLength: 15000 },
  },
  rail: { kind: "RAIL", typeId: null, code: "DIN", description: "Rail" },
};

describe("componentInputOf", () => {
  it.each(Object.entries(inputs))("gives back the columns of a %s row", (_, raw) => {
    const columns = componentColumns(ComponentInput.parse(raw));
    const again = componentColumns(ComponentInput.parse(componentInputOf(columns)));
    expect(again).toEqual(columns);
  });
});

const entry = (raw: object, type: string | null = "Contactors", image: string | null = null) =>
  catalogComponentEntry(componentColumns(ComponentInput.parse(raw)), type, image);

const catalog = (part: Partial<CatalogFile> = {}): CatalogFile => ({
  format: CATALOG_FILE_FORMAT,
  version: CATALOG_FILE_VERSION,
  exportedAt: "2026-12-04T12:00:00.000Z",
  componentTypes: [{ name: "Contactors", sortOrder: 0, active: true, fillColor: null }],
  cabinetTypes: [{ name: "Wall", sortOrder: 0, active: true }],
  cableGlands: [{ size: "M20", holeDiameter: 205, active: true, image: null }],
  components: [entry(inputs.standard!)],
  ...part,
});

const noUse = { componentsInUse: new Set<string>(), images: new Set<string>() };
const picture = `${"a".repeat(64)}.png`;

describe("catalog file", () => {
  it("parses an exported catalog", () => {
    expect(CatalogFile.safeParse(catalog()).success).toBe(true);
  });

  it("refuses another version or format", () => {
    expect(CatalogFile.safeParse({ ...catalog(), version: 2 }).success).toBe(false);
    expect(CatalogFile.safeParse({ ...catalog(), format: "other" }).success).toBe(false);
  });

  it("holds components without database ids", () => {
    const e = entry(inputs.standard!);
    expect(e).not.toHaveProperty("typeId");
    expect(e).not.toHaveProperty("id");
    expect(e).toMatchObject({ type: "Contactors", image: null, manufacturer: "Acme" });
  });
});

describe("readCatalogComponent", () => {
  it("checks a row with the edit form's rules", () => {
    const ok = readCatalogComponent(entry(inputs.fuse!));
    expect(ok).toMatchObject({
      ok: true,
      type: "Contactors",
      input: { kind: "FUSE", typeId: null },
    });
    const bad = readCatalogComponent({
      ...entry(inputs.fuse!),
      attributes: { amperage: -1, poles: 1 },
    });
    expect(bad.ok).toBe(false);
  });

  it("doesn't import the built-in DIN rail", () => {
    const read = readCatalogComponent({
      ...entry(inputs.rail!),
      manufacturer: "Generic",
      partNumber: "TS35x7.5",
    });
    expect(read).toEqual({ ok: false, errors: ["The DIN rail is built in, so it isn't imported"] });
  });
});

describe("fieldChanges", () => {
  it("lists nested fields by path", () => {
    expect(fieldChanges({ a: 1, b: { c: 2, d: 3 } }, { a: 1, b: { c: 4, d: 3 }, e: null })).toEqual(
      [{ field: "b.c", from: 2, to: 4 }],
    );
  });
});

describe("diffCatalog", () => {
  it("finds nothing to do when the file matches the catalog", () => {
    const diff = diffCatalog(catalog(), catalog(), noUse);
    for (const rows of Object.values(diff)) {
      expect(rows.map((r) => r.status)).toEqual(rows.map(() => "same"));
    }
  });

  it("marks rows missing from the catalog as new", () => {
    const diff = diffCatalog(
      catalog(),
      catalog({ componentTypes: [], cabinetTypes: [], cableGlands: [], components: [] }),
      noUse,
    );
    expect(diff.cabinetTypes[0]).toMatchObject({ status: "new", label: "Wall" });
    expect(diff.cableGlands[0]).toMatchObject({ status: "new", label: "M20" });
    expect(diff.componentTypes[0]).toMatchObject({ status: "new" });
    // The component's type is new too: it must come with it.
    expect(diff.components[0]).toMatchObject({
      status: "new",
      label: "Acme X-1",
      requires: ["Contactors"],
    });
  });

  it("lists what changed, field by field", () => {
    const file = catalog({
      componentTypes: [{ name: "Contactors", sortOrder: 0, active: true, fillColor: "#ff0000" }],
      cableGlands: [{ size: "M20", holeDiameter: 210, active: false, image: picture }],
      components: [entry({ ...inputs.relayOnBase!, code: "C1" })],
    });
    const current = catalog({
      components: [
        entry({
          ...inputs.relayOnBase!,
          attributes: {
            ...(inputs.relayOnBase as { attributes: object }).attributes,
            mountedDepth: 750,
          },
        }),
      ],
    });
    const diff = diffCatalog(file, current, { ...noUse, images: new Set([picture]) });
    expect(diff.componentTypes[0]!.changes).toEqual([
      { field: "fillColor", from: null, to: "#ff0000" },
    ]);
    expect(diff.cableGlands[0]!.changes).toEqual([
      { field: "holeDiameter", from: 205, to: 210 },
      { field: "active", from: true, to: false },
      { field: "image", from: null, to: picture },
    ]);
    expect(diff.components[0]).toMatchObject({
      status: "changed",
      changes: [{ field: "attributes.mountedDepth", from: 750, to: 800 }],
    });
  });

  it("compares with defaults filled in", () => {
    const current = catalog();
    const file = catalog({
      components: [{ ...entry(inputs.standard!), description: "", snappable: undefined }],
    });
    expect(diffCatalog(file, current, noUse).components[0]!.status).toBe("same");
  });

  it("keeps a through-hole part's shape while it's mounted in a hole", () => {
    const current = catalog({ components: [entry(inputs.pushbutton!)] });
    const square = entry({ ...inputs.pushbutton!, height: 220, attributes: { shape: "RECT" } });
    const inUse = new Set([componentKey({ manufacturer: "Acme", partNumber: "X-1" })]);
    const file = catalog({ components: [square] });
    expect(
      diffCatalog(file, current, { componentsInUse: inUse, images: new Set() }).components[0]!
        .errors,
    ).toEqual(["It's mounted in a hole, so its shape can't change"]);
    expect(diffCatalog(file, current, noUse).components[0]!.status).toBe("changed");
  });

  it("refuses rows that can't be imported", () => {
    const other = entry({ ...inputs.fuse!, partNumber: "Y-2", code: "C1" });
    const file = catalog({
      cableGlands: [
        { size: "M20", holeDiameter: 205, active: true, image: picture },
        { size: "M20", holeDiameter: 205, active: true, image: null },
      ],
      components: [
        entry({ ...inputs.standard!, kind: "SAFETY" }),
        other,
        entry({ ...inputs.fuse!, partNumber: "Z-3", code: null }, "Unknown"),
      ],
    });
    const inUse = new Set([componentKey({ manufacturer: "Acme", partNumber: "X-1" })]);
    const diff = diffCatalog(file, catalog(), { componentsInUse: inUse, images: new Set() });
    expect(diff.cableGlands.map((r) => r.errors)).toEqual([
      ["Its picture is missing from the file"],
      ["Appears more than once in the file"],
    ]);
    expect(diff.components.map((r) => [r.status, r.errors])).toEqual([
      ["error", ["It's in use, so its kind can't change"]],
      ["error", ['Its code "C1" belongs to Acme X-1']],
      ["error", ['Its type "Unknown" is in neither this catalog nor the file']],
    ]);
  });

  it("keeps a part expandable while working revisions place it as a row", () => {
    const current = catalog({ components: [entry({ ...inputs.safety!, active: true })] });
    const file = catalog({
      components: [entry({ ...inputs.safety!, active: true, expandable: false })],
    });
    const key = componentKey({ manufacturer: "Acme", partNumber: "X-1" });
    expect(diffCatalog(file, current, noUse).components[0]!.status).toBe("changed");
    expect(
      diffCatalog(file, current, { ...noUse, componentsInRows: new Set([key]) }).components[0]!
        .errors,
    ).toEqual([
      "Working revisions place it as a row of several modules, so it must stay expandable",
    ]);
  });

  it("lets a component change kind while nothing uses it", () => {
    const file = catalog({ components: [entry({ ...inputs.standard!, kind: "SAFETY" })] });
    expect(diffCatalog(file, catalog(), noUse).components[0]).toMatchObject({
      status: "changed",
      changes: [{ field: "kind", from: "STANDARD", to: "SAFETY" }],
    });
  });
});

describe("checkCatalogSelection", () => {
  const empty = catalog({ componentTypes: [], cabinetTypes: [], cableGlands: [], components: [] });
  const file = catalog();
  const diff = diffCatalog(file, empty, noUse);
  const none = { componentTypes: [], cabinetTypes: [], cableGlands: [], components: [] };

  it("accepts new rows with the types they need", () => {
    expect(
      checkCatalogSelection(diff, file, { ...none, componentTypes: [0], components: [0] }),
    ).toEqual([]);
  });

  it("refuses a component without its new type, rows that don't exist, and same rows", () => {
    expect(
      checkCatalogSelection(diff, file, { ...none, components: [0], cabinetTypes: [3] }),
    ).toEqual([
      "Cabinet types: there's no row 3 in the file",
      'Components: Acme X-1 needs the new type "Contactors"',
    ]);
    const same = diffCatalog(file, file, noUse);
    expect(checkCatalogSelection(same, file, { ...none, cableGlands: [0] })).toEqual([
      "Cable glands: M20 can't be applied (same)",
    ]);
  });
});
