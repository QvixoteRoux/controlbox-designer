import { describe, expect, it } from "vitest";
import {
  BUILT_IN_RAIL,
  fitsHole,
  canPlaceOnPlaten,
  centredRailEdgeOffset,
  ComponentInput,
  componentColumns,
  DEFAULT_STOCK_LENGTH,
  isBuiltIn,
  RAIL_WIDTH,
  stockLength,
  terminalLevels,
  endPlateOf,
  throughHoleOf,
} from "./component.js";
import { ComponentKind } from "./enums.js";
import { isStrip } from "./placement.js";

const identity = { manufacturer: "Acme", partNumber: "X-1" };
const box = { height: 900, width: 52, depth: 600 };

const parse = (input: object) => ComponentInput.safeParse(input);

describe("ComponentInput", () => {
  it("accepts each kind with only its own fields, filling defaults", () => {
    expect(parse({ kind: "STANDARD", ...identity, ...box }).success).toBe(true);
    expect(
      parse({ kind: "FUSE", ...identity, ...box, attributes: { amperage: 10, poles: 1 } }).success,
    ).toBe(true);
    expect(
      parse({
        kind: "TERMINAL_BLOCK",
        ...identity,
        ...box,
        railEdgeOffset: 200,
        attributes: { levels: 2 },
      }).success,
    ).toBe(true);
    expect(
      parse({ kind: "GROUND_TERMINAL", ...identity, ...box, railEdgeOffset: 200 }).success,
    ).toBe(true);
    expect(parse({ kind: "GUTTER", ...identity, width: 600 }).success).toBe(true);
    expect(parse({ kind: "RAIL", code: "R1" }).success).toBe(true);
  });

  it("allows terminal blocks of 1 to 4 levels", () => {
    const terminal = (levels: number) =>
      parse({
        kind: "TERMINAL_BLOCK",
        ...identity,
        ...box,
        railEdgeOffset: 0,
        attributes: { levels },
      }).success;
    expect([0, 1, 2, 3, 4, 5].map(terminal)).toEqual([false, true, true, true, true, false]);
  });

  it("takes an optional end plate on terminal blocks: thickness, one side, part number", () => {
    const attributes = (r: { data?: unknown }) => (r.data as { attributes?: unknown }).attributes;
    const terminal = (endPlate: unknown) =>
      parse({
        kind: "TERMINAL_BLOCK",
        ...identity,
        ...box,
        railEdgeOffset: 0,
        attributes: { levels: 1, endPlate },
      });
    const plate = { thickness: 15, side: "LEFT", partNumber: " WAP 2.5-10 " };
    expect(attributes(terminal(plate))).toEqual({
      levels: 1,
      endPlate: { thickness: 15, side: "LEFT", partNumber: "WAP 2.5-10" },
    });
    expect(attributes(terminal({ thickness: 15, side: "RIGHT" }))).toMatchObject({
      endPlate: { partNumber: null },
    });
    expect(terminal(null).success).toBe(true);
    expect(terminal({ ...plate, side: "BOTH" }).success).toBe(false);
    expect(terminal({ ...plate, thickness: 0 }).success).toBe(false);
    // Older rows have no end plate key at all.
    expect(
      attributes(
        parse({
          kind: "TERMINAL_BLOCK",
          ...identity,
          ...box,
          railEdgeOffset: 0,
          attributes: { levels: 1 },
        }),
      ),
    ).toEqual({ levels: 1, endPlate: null });
    // Ground terminals don't take one.
    expect(
      parse({
        kind: "GROUND_TERMINAL",
        ...identity,
        ...box,
        railEdgeOffset: 0,
        attributes: { endPlate: plate },
      }).success,
    ).toBe(false);
  });

  it("needs a rail offset for terminals", () => {
    expect(parse({ kind: "GROUND_TERMINAL", ...identity, ...box }).success).toBe(false);
  });

  it("rejects attributes that belong to another kind", () => {
    expect(
      parse({ kind: "STANDARD", ...identity, ...box, attributes: { levels: 2 } }).success,
    ).toBe(false);
    expect(parse({ kind: "FUSE", ...identity, ...box, attributes: {} }).success).toBe(false);
    expect(
      parse({
        kind: "GROUND_TERMINAL",
        ...identity,
        ...box,
        railEdgeOffset: 0,
        attributes: { levels: 2 },
      }).success,
    ).toBe(false);
  });

  it("rejects fractional lengths", () => {
    expect(parse({ kind: "STANDARD", ...identity, ...box, width: 5.2 }).success).toBe(false);
  });

  it("rejects a rail offset on a component that isn't rail mounted", () => {
    expect(parse({ kind: "STANDARD", ...identity, ...box, railEdgeOffset: 200 }).success).toBe(
      false,
    );
    expect(
      parse({ kind: "STANDARD", ...identity, ...box, railMount: true, railEdgeOffset: 200 })
        .success,
    ).toBe(true);
  });

  it("turns empty optional text into null", () => {
    const r = ComponentInput.parse({
      kind: "STANDARD",
      ...identity,
      ...box,
      code: " ",
      description: "",
    });
    expect(r).toMatchObject({ code: null, description: null });
  });
});

describe("componentColumns", () => {
  it("fixes the built-in rail: TS35 × 7.5, 2000 mm stock, only type/code/description editable", () => {
    const cols = componentColumns(
      ComponentInput.parse({
        kind: "RAIL",
        code: "DIN",
        description: "My rail",
        // Ignored: the rail's identity and sizes are fixed.
        manufacturer: "Acme",
        depth: 150,
        active: false,
      }),
    );
    expect(cols).toMatchObject({
      manufacturer: BUILT_IN_RAIL.manufacturer,
      partNumber: BUILT_IN_RAIL.partNumber,
      code: "DIN",
      description: "My rail",
      width: RAIL_WIDTH,
      height: 0,
      depth: 75,
      active: true,
      railMount: false,
      railEdgeOffset: null,
      attributes: { stockLength: DEFAULT_STOCK_LENGTH },
    });
    expect(isBuiltIn({ kind: "RAIL" })).toBe(true);
    expect(isBuiltIn({ kind: "GUTTER" })).toBe(false);
  });

  it("keeps a gutter's height for 3D only, 0 when not given", () => {
    expect(
      componentColumns(ComponentInput.parse({ kind: "GUTTER", ...identity, width: 600 })),
    ).toMatchObject({ width: 600, height: 0, depth: 0 });
  });

  it("always mounts terminals on the rail, snappable by default", () => {
    expect(
      componentColumns(
        ComponentInput.parse({ kind: "GROUND_TERMINAL", ...identity, ...box, railEdgeOffset: 150 }),
      ),
    ).toMatchObject({ railMount: true, railEdgeOffset: 150, snappable: true, inputVoltage: null });
  });

  it("makes every part snappable by default, unless switched off", () => {
    const standard = { kind: "STANDARD", ...identity, ...box, railMount: true };
    expect(componentColumns(ComponentInput.parse(standard)).snappable).toBe(true);
    expect(
      componentColumns(ComponentInput.parse({ ...standard, snappable: false })).snappable,
    ).toBe(false);
  });

  it("takes a safety device with the same fields as a standard part", () => {
    const input = {
      ...identity,
      ...box,
      inputVoltage: "24 V DC",
      railMount: true,
      railEdgeOffset: 200,
    };
    const safety = componentColumns(ComponentInput.parse({ kind: "SAFETY", ...input }));
    const standard = componentColumns(ComponentInput.parse({ kind: "STANDARD", ...input }));
    expect(safety).toEqual({ ...standard, kind: "SAFETY" });
    expect(ComponentKind.options.indexOf("SAFETY")).toBe(
      ComponentKind.options.indexOf("STANDARD") + 1,
    );
  });

  it("takes a safety controller with the same fields as a standard part, after Safety", () => {
    const input = {
      ...identity,
      ...box,
      inputVoltage: "24 V DC",
      railMount: true,
      railEdgeOffset: 200,
    };
    const parse = (kind: string) => componentColumns(ComponentInput.parse({ kind, ...input }));
    expect(parse("SAFETY_CONTROLLER")).toEqual({ ...parse("STANDARD"), kind: "SAFETY_CONTROLLER" });
    expect(ComponentKind.options.indexOf("SAFETY_CONTROLLER")).toBe(
      ComponentKind.options.indexOf("SAFETY") + 1,
    );
  });

  it("lets Standard, Safety, Safety controller and Fuse parts be expandable, never terminals or profiles", () => {
    const fields = { ...identity, ...box, expandable: true };
    const columns = (input: object) => componentColumns(ComponentInput.parse(input));
    expect(columns({ kind: "STANDARD", ...identity, ...box }).expandable).toBe(false);
    expect(columns({ kind: "STANDARD", ...fields }).expandable).toBe(true);
    expect(columns({ kind: "SAFETY", ...fields }).expandable).toBe(true);
    expect(columns({ kind: "SAFETY_CONTROLLER", ...fields }).expandable).toBe(true);
    expect(
      columns({ kind: "FUSE", ...fields, attributes: { amperage: 10, poles: 1 } }).expandable,
    ).toBe(true);
    expect(
      columns({ kind: "TERMINAL_BLOCK", ...fields, railEdgeOffset: 150, attributes: { levels: 1 } })
        .expandable,
    ).toBe(false);
    expect(columns({ kind: "GUTTER", ...identity, width: 600, expandable: true }).expandable).toBe(
      false,
    );
  });

  it("centres a part on the rail: (height − 35 mm) / 2, never negative", () => {
    expect(centredRailEdgeOffset(900)).toBe(275); // 90 mm part → 27.5 mm
    expect(centredRailEdgeOffset(RAIL_WIDTH)).toBe(0);
    expect(centredRailEdgeOffset(451)).toBe(51); // half of 10.1 mm, rounded to 0.1 mm
    expect(centredRailEdgeOffset(300)).toBeNull();
  });

  describe("through-hole parts", () => {
    const parse = (input: object) =>
      ComponentInput.safeParse({ kind: "THROUGH_HOLE", ...identity, ...input });
    const columns = (input: object) => {
      const parsed = parse(input);
      if (!parsed.success) throw parsed.error;
      return componentColumns(parsed.data);
    };

    it("store a round part as diameter × diameter, its cut and flange from the attributes", () => {
      const cols = columns({
        width: 220,
        attributes: { shape: "ROUND", clearance: 5, flange: { width: 300 } },
      });
      expect(cols).toMatchObject({ width: 220, height: 220, depth: 0, railMount: false });
      expect(cols.attributes).toEqual({
        shape: "ROUND",
        clearance: 5,
        flange: { width: 300, height: 300 },
      });
      expect(throughHoleOf({ ...cols, kind: "THROUGH_HOLE" })).toEqual({
        shape: "ROUND",
        cut: { width: 225, height: 225 },
        flange: { width: 300, height: 300 },
      });
    });

    it("store a rectangular part as typed; no flange is fine", () => {
      const cols = columns({
        width: 1000,
        height: 800,
        depth: 500,
        attributes: { shape: "RECT", clearance: 10 },
      });
      expect(cols).toMatchObject({ width: 1000, height: 800, depth: 500 });
      expect(throughHoleOf({ ...cols, kind: "THROUGH_HOLE" })).toEqual({
        shape: "RECT",
        cut: { width: 1010, height: 810 },
        flange: null,
      });
    });

    it("need a height, and a flange height, when rectangular", () => {
      expect(parse({ width: 1000, attributes: { shape: "RECT" } }).error?.issues[0]?.path).toEqual([
        "height",
      ]);
      const noFlangeHeight = parse({
        width: 1000,
        height: 800,
        attributes: { shape: "RECT", flange: { width: 1200 } },
      });
      expect(noFlangeHeight.error?.issues[0]?.path).toEqual(["attributes", "flange", "height"]);
    });

    it("refuse a flange smaller than the hole", () => {
      const small = parse({
        width: 220,
        attributes: { shape: "ROUND", clearance: 5, flange: { width: 224 } },
      });
      expect(small.error?.issues[0]?.message).toBe("Smaller than the hole it sits around");
      expect(
        parse({ width: 220, attributes: { shape: "ROUND", clearance: 5, flange: { width: 225 } } })
          .success,
      ).toBe(true);
    });

    it("fit only holes of their shape; no other kind fits a hole", () => {
      const button = columns({ width: 220, attributes: { shape: "ROUND" } });
      const hmi = columns({ width: 1000, height: 800, attributes: { shape: "RECT" } });
      expect(fitsHole(button, "ROUND_HOLE")).toBe(true);
      expect(fitsHole(button, "RECT_HOLE")).toBe(false);
      expect(fitsHole(hmi, "RECT_HOLE")).toBe(true);
      expect(fitsHole(hmi, "ROUND_HOLE")).toBe(false);
      expect(
        fitsHole({ kind: "STANDARD", width: 220, height: 220, attributes: {} }, "ROUND_HOLE"),
      ).toBe(false);
    });

    it("never go on the platen; other kinds have no hole", () => {
      expect(canPlaceOnPlaten("THROUGH_HOLE")).toBe(false);
      expect(canPlaceOnPlaten("STANDARD")).toBe(true);
      expect(throughHoleOf({ kind: "STANDARD", width: 1, height: 1, attributes: {} })).toBeNull();
    });
  });

  it("places terminals and expandable parts as strips", () => {
    expect(isStrip({ kind: "TERMINAL_BLOCK" })).toBe(true);
    expect(isStrip({ kind: "STANDARD", expandable: false })).toBe(false);
    expect(isStrip({ kind: "STANDARD", expandable: true })).toBe(true);
  });

  it("drops electrical fields on kinds that don't use them", () => {
    const cols = componentColumns(
      ComponentInput.parse({
        kind: "GUTTER",
        ...identity,
        width: 600,
        inputVoltage: "24VDC",
        phases: 3,
      }),
    );
    expect(cols).toMatchObject({ inputVoltage: null, phases: null });
  });
});

describe("attribute helpers", () => {
  it("reads terminal levels and stock lengths", () => {
    expect(terminalLevels({ kind: "TERMINAL_BLOCK", attributes: { levels: 3 } })).toBe(3);
    const endPlate = { thickness: 15, side: "RIGHT", partNumber: null };
    expect(endPlateOf({ kind: "TERMINAL_BLOCK", attributes: { levels: 1, endPlate } })).toEqual(
      endPlate,
    );
    expect(endPlateOf({ kind: "TERMINAL_BLOCK", attributes: { levels: 1 } })).toBeNull();
    expect(endPlateOf({ kind: "GROUND_TERMINAL", attributes: { endPlate } })).toBeNull();
    expect(terminalLevels({ kind: "GROUND_TERMINAL", attributes: {} })).toBe(1);
    expect(terminalLevels({ kind: "STANDARD", attributes: {} })).toBe(0);
    expect(stockLength({ kind: "RAIL", attributes: { stockLength: 10000 } })).toBe(10000);
    expect(stockLength({ kind: "GUTTER", attributes: {} })).toBe(DEFAULT_STOCK_LENGTH);
    expect(stockLength({ kind: "FUSE", attributes: {} })).toBeNull();
  });
});
