import { z } from "zod";
import { HexColor, Id, IdParams, NonNegativeUnits, PositiveUnits, Timestamp } from "./common.js";
import { ComponentKind } from "./enums.js";

// One catalog table; `kind` decides which fields apply and what `attributes` holds
// (guidelines/data-model.md). Every size is in 0.1 mm.

/** DIN rail is always 35 mm wide. */
export const RAIL_WIDTH = 350;

/**
 * Rail edge offset that centres a part (or a relay's base) of this height on the rail; null when
 * the part is shorter than the rail, as the offset can't be negative.
 */
export function centredRailEdgeOffset(height: number): number | null {
  return height >= RAIL_WIDTH ? Math.round((height - RAIL_WIDTH) / 2) : null;
}
/** Rails and wire ducts come 2000 mm long and are cut to fit. */
export const DEFAULT_STOCK_LENGTH = 20000;
/**
 * The one DIN rail in the catalog: TS35 × 7.5 (EN 60715), the same across manufacturers.
 * A migration adds it to every database; it can't be added again, resized, deactivated or
 * deleted. Only its type, code, description and picture can be edited.
 * Keep in step with migration `builtin_din_rail` and `prisma/sql/constraints.sql`.
 */
export const BUILT_IN_RAIL = {
  kind: "RAIL",
  manufacturer: "Generic",
  partNumber: "TS35x7.5",
  description: "DIN rail 35 × 7.5 mm (EN 60715)",
  height: 0,
  width: RAIL_WIDTH,
  depth: 75,
  stockLength: DEFAULT_STOCK_LENGTH,
} as const;
/** Built-in parts (only the DIN rail) can't be added, deleted or resized. */
export const isBuiltIn = (c: { kind: ComponentKind }) => c.kind === "RAIL";
/** Terminal blocks have 1 to 4 levels (4 is rare). */
export const MAX_TERMINAL_LEVELS = 4;

// ── Attributes per kind ──

export const StandardAttributes = z.strictObject({});
export const FuseAttributes = z.strictObject({
  amperage: z.number().positive(),
  poles: z.number().int().positive(),
});
/** The side of a strip its end plate closes: LEFT = the strip's start (the top on a vertical rail). */
export const EndPlateSide = z.enum(["LEFT", "RIGHT"]);
export type EndPlateSide = z.infer<typeof EndPlateSide>;
/**
 * The end plate a terminal block takes (owner, 2026-12-16): one per strip, on one side, switched
 * on or off per placed strip (`placement.endPlate`). The part number is for the bill of materials.
 */
export const EndPlate = z.strictObject({
  thickness: PositiveUnits,
  side: EndPlateSide,
  partNumber: z.string().trim().min(1).max(100).nullable().default(null),
});
export type EndPlate = z.infer<typeof EndPlate>;
export const TerminalBlockAttributes = z.strictObject({
  levels: z.number().int().min(1).max(MAX_TERMINAL_LEVELS),
  endPlate: EndPlate.nullable().default(null),
});
/** Ground (PE) terminals: always 1 level, drawn green/yellow. */
export const GroundTerminalAttributes = z.strictObject({});
const StockLength = PositiveUnits.default(DEFAULT_STOCK_LENGTH);
export const GutterAttributes = z.strictObject({ stockLength: StockLength });
export const RailAttributes = z.strictObject({ stockLength: StockLength });

// ── Input (POST / PUT body) ──
// Each kind takes only the fields that mean something for it; the API fills in the rest
// (e.g. a rail's width is always RAIL_WIDTH and it is never rail mounted itself).

const Text = (max: number) => z.string().trim().min(1, "Required").max(max);
const OptionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .default(null)
    .transform((s) => (s === "" ? null : s));

// ── Relays ──
// A relay usually plugs into a base (socket, a second part number) that mounts on the rail and
// takes the wiring (owner, 2026-11-18). Both are typed in the relay's catalog entry. On the
// platen the pair is one box: the outline of base and relay together, the relay centred on the
// base. The row's height / width / depth / rail offset hold that outline, so all the rail and
// snap geometry works unchanged; `attributes` keeps the sizes as typed.

/** A relay's base (socket). */
export const RelayBase = z.strictObject({
  manufacturer: Text(100),
  partNumber: Text(100),
  width: PositiveUnits,
  height: PositiveUnits,
  depth: PositiveUnits,
});
export type RelayBase = z.infer<typeof RelayBase>;

/** What a relay row keeps in `attributes`, as typed, so the form can show it again. */
export const RelayAttributes = z.strictObject({
  /** The relay plugs into a base that mounts on the rail. */
  baseMount: z.boolean(),
  /** The relay's own size (the row's columns hold the outline with the base). */
  relay: z.strictObject({ width: PositiveUnits, height: PositiveUnits, depth: PositiveUnits }),
  base: RelayBase.nullable(),
  /** Base and relay together, as mounted: typed, since the plug-in overlap varies by base. */
  mountedDepth: PositiveUnits.nullable(),
  /** From the base's top edge to the rail's top edge, as typed (base mounted, on a rail). */
  baseRailEdgeOffset: NonNegativeUnits.nullable(),
});
export type RelayAttributes = z.infer<typeof RelayAttributes>;

const RelayInputAttributes = z.strictObject({
  baseMount: z.boolean().default(true),
  base: RelayBase.nullable().default(null),
  mountedDepth: PositiveUnits.nullable().default(null),
});

/**
 * Relay on its base: the outline (the larger of the two in each direction) and where base and
 * relay sit in it, both centred, unrotated (width along x). `baseTop` is the base's top edge
 * below the outline's, for turning the base's rail offset into the outline's.
 */
export function relayOutline(
  relay: { width: number; height: number },
  base: { width: number; height: number },
) {
  const width = Math.max(relay.width, base.width);
  const height = Math.max(relay.height, base.height);
  const at = (b: { width: number; height: number }) => ({
    x: (width - b.width) / 2,
    y: (height - b.height) / 2,
    width: b.width,
    height: b.height,
  });
  return {
    width,
    height,
    base: at(base),
    relay: at(relay),
    baseTop: Math.round((height - base.height) / 2),
  };
}

/** A relay mounted on a base, from a part's kind and attributes; null for anything else. */
export function relayOnBase(part: { kind: ComponentKind; attributes: unknown }) {
  if (part.kind !== "RELAY") return null;
  const a = RelayAttributes.safeParse(part.attributes);
  if (!a.success || !a.data.baseMount || a.data.base === null) return null;
  return { ...a.data, base: a.data.base, outline: relayOutline(a.data.relay, a.data.base) };
}

// ── Through-hole parts ──
// Parts that mount in a hole in a cabinet face, never on the platen (pushbuttons, pilot lights,
// connectors, HMIs, fans; owner, 2026-12-14). The body goes through a round or rectangular hole
// cut at its size + the clearance; an optional flange (an HMI's front frame) sits outside on the
// face, centred on the hole. A hole that holds one takes its size from the catalog.

export const HoleShape = z.enum(["ROUND", "RECT"]);
export type HoleShape = z.infer<typeof HoleShape>;

/** What a through-hole row keeps in `attributes`. Round parts: width = height = diameter. */
export const ThroughHoleAttributes = z.strictObject({
  shape: HoleShape,
  /** Added to each dimension of the body: the hole is cut at body + clearance. */
  clearance: NonNegativeUnits,
  /** Outside the cabinet, centred on the hole; null when the part has none. */
  flange: z.strictObject({ width: PositiveUnits, height: PositiveUnits }).nullable(),
});
export type ThroughHoleAttributes = z.infer<typeof ThroughHoleAttributes>;

const Size2D = z.object({ width: PositiveUnits, height: PositiveUnits });

/** A through-hole part's hole and flange (unrotated, width along x). */
export const ThroughHoleSize = z.object({
  shape: HoleShape,
  /** The hole to cut: body + clearance. Round: width = height = diameter. */
  cut: Size2D,
  flange: Size2D.nullable(),
});
export type ThroughHoleSize = z.infer<typeof ThroughHoleSize>;

/** The hole and flange of a through-hole part (live or from a snapshot); null for other kinds. */
export function throughHoleOf(part: {
  kind: ComponentKind;
  width: number;
  height: number;
  attributes: unknown;
}): ThroughHoleSize | null {
  if (part.kind !== "THROUGH_HOLE") return null;
  const a = ThroughHoleAttributes.safeParse(part.attributes);
  if (!a.success) return null;
  return {
    shape: a.data.shape,
    cut: { width: part.width + a.data.clearance, height: part.height + a.data.clearance },
    flange: a.data.flange,
  };
}

/** Kinds that never go on the platen: through-hole parts mount in cabinet faces only. */
export const canPlaceOnPlaten = (kind: ComponentKind) => kind !== "THROUGH_HOLE";

const identity = {
  typeId: Id.nullable().default(null),
  manufacturer: Text(100),
  partNumber: Text(100),
  /** Internal ID / code. Optional, unique when set. */
  code: OptionalText(50),
  description: OptionalText(500),
  active: z.boolean().default(true),
};

const electrical = {
  inputVoltage: OptionalText(50),
  /** AC only: 1 or 3. null for DC or not applicable. */
  phases: z
    .union([z.literal(1), z.literal(3)])
    .nullable()
    .default(null),
};

const box = { height: PositiveUnits, width: PositiveUnits, depth: PositiveUnits };

const mounting = {
  railMount: z.boolean().default(false),
  /** Distance from the component's top edge to the rail's top edge. Only when railMount. */
  railEdgeOffset: NonNegativeUnits.nullable().default(null),
  snappable: z.boolean().default(true),
  /** Placed as a row of identical modules side by side, like a terminal strip. */
  expandable: z.boolean().default(false),
};

/** Terminals always sit on a rail, so the rail offset is required and they snap side by side. */
const terminalMounting = {
  railEdgeOffset: NonNegativeUnits,
  snappable: z.boolean().default(true),
};

const railOffsetOnlyWhenRailMounted = (c: {
  railMount?: boolean;
  railEdgeOffset?: number | null;
}) => c.railMount !== false || c.railEdgeOffset == null;
const railOffsetError = {
  message: "Only for rail-mounted components",
  path: ["railEdgeOffset"],
};

const StandardInput = z
  .object({
    kind: z.literal("STANDARD"),
    ...identity,
    ...electrical,
    ...box,
    ...mounting,
    attributes: StandardAttributes.default({}),
  })
  .refine(railOffsetOnlyWhenRailMounted, railOffsetError);
/** Safety devices: the same fields as STANDARD, drawn in their own colour. */
const SafetyInput = z
  .object({
    kind: z.literal("SAFETY"),
    ...identity,
    ...electrical,
    ...box,
    ...mounting,
    attributes: StandardAttributes.default({}),
  })
  .refine(railOffsetOnlyWhenRailMounted, railOffsetError);
/** Safety controllers (PNOZmulti, Flexi Soft…): the same fields as STANDARD, own colour. */
const SafetyControllerInput = z
  .object({
    kind: z.literal("SAFETY_CONTROLLER"),
    ...identity,
    ...electrical,
    ...box,
    ...mounting,
    attributes: StandardAttributes.default({}),
  })
  .refine(railOffsetOnlyWhenRailMounted, railOffsetError);
const FuseInput = z
  .object({
    kind: z.literal("FUSE"),
    ...identity,
    ...electrical,
    ...box,
    ...mounting,
    attributes: FuseAttributes,
  })
  .refine(railOffsetOnlyWhenRailMounted, railOffsetError);
/** Relays: Standard fields for the relay itself, plus its base when base mounted (default). */
const RelayInput = z
  .object({
    kind: z.literal("RELAY"),
    ...identity,
    ...electrical,
    ...box,
    railMount: mounting.railMount,
    /** Base mounted: from the base's top edge; otherwise from the relay's. */
    railEdgeOffset: mounting.railEdgeOffset,
    snappable: mounting.snappable,
    attributes: RelayInputAttributes.default({ baseMount: true, base: null, mountedDepth: null }),
  })
  .refine(railOffsetOnlyWhenRailMounted, railOffsetError)
  .refine((c) => !c.attributes.baseMount || c.attributes.base !== null, {
    message: "Fill in the base, or turn Base mount off",
    path: ["attributes", "base"],
  })
  .refine((c) => !c.attributes.baseMount || c.attributes.mountedDepth !== null, {
    message: "Required with a base",
    path: ["attributes", "mountedDepth"],
  });
const TerminalBlockInput = z.object({
  kind: z.literal("TERMINAL_BLOCK"),
  ...identity,
  ...box,
  ...terminalMounting,
  attributes: TerminalBlockAttributes,
});
const GroundTerminalInput = z.object({
  kind: z.literal("GROUND_TERMINAL"),
  ...identity,
  ...box,
  ...terminalMounting,
  attributes: GroundTerminalAttributes.default({}),
});
const GutterInput = z.object({
  kind: z.literal("GUTTER"),
  ...identity,
  /** Duct width: the size that matters on the platen. */
  width: PositiveUnits,
  /** Duct height, only for 3D views. 0 = not given. */
  depth: NonNegativeUnits.default(0),
  attributes: GutterAttributes.default({ stockLength: DEFAULT_STOCK_LENGTH }),
});
/**
 * Through-hole parts. Round: `width` is the body diameter and `height` is left out. The flange
 * may not be smaller than the hole it sits around.
 */
const ThroughHoleInput = z
  .object({
    kind: z.literal("THROUGH_HOLE"),
    ...identity,
    ...electrical,
    width: PositiveUnits,
    height: PositiveUnits.nullable().default(null),
    /** Behind the panel. 0 = not given. */
    depth: NonNegativeUnits.default(0),
    attributes: z.strictObject({
      shape: HoleShape,
      clearance: NonNegativeUnits.default(0),
      flange: z
        .strictObject({ width: PositiveUnits, height: PositiveUnits.nullable().default(null) })
        .nullable()
        .default(null),
    }),
  })
  .refine((c) => c.attributes.shape === "ROUND" || c.height !== null, {
    message: "Required",
    path: ["height"],
  })
  .refine(
    (c) =>
      c.attributes.shape === "ROUND" ||
      c.attributes.flange === null ||
      c.attributes.flange.height !== null,
    { message: "Required", path: ["attributes", "flange", "height"] },
  )
  .refine(
    (c) => {
      const f = c.attributes.flange;
      if (f === null) return true;
      const round = c.attributes.shape === "ROUND";
      const clear = c.attributes.clearance;
      return f.width >= c.width + clear && (round || (f.height ?? 0) >= (c.height ?? 0) + clear);
    },
    { message: "Smaller than the hole it sits around", path: ["attributes", "flange", "width"] },
  );

/** Only for editing the built-in rail (BUILT_IN_RAIL): everything else about it is fixed. */
const RailInput = z.object({
  kind: z.literal("RAIL"),
  typeId: identity.typeId,
  code: identity.code,
  description: identity.description,
});

/** POST /api/components and PUT /api/components/:id. */
export const ComponentInput = z.discriminatedUnion("kind", [
  StandardInput,
  SafetyInput,
  SafetyControllerInput,
  FuseInput,
  RelayInput,
  ThroughHoleInput,
  TerminalBlockInput,
  GroundTerminalInput,
  GutterInput,
  RailInput,
]);
export type ComponentInput = z.infer<typeof ComponentInput>;
export type ComponentInputOf<K extends ComponentKind> = Extract<ComponentInput, { kind: K }>;

/** Every column of a catalog row, filled in from a kind's input. */
export function componentColumns(input: ComponentInput) {
  if (input.kind === "RAIL") {
    const { stockLength, ...fixed } = BUILT_IN_RAIL;
    return {
      ...fixed,
      typeId: input.typeId,
      code: input.code,
      description: input.description,
      active: true,
      attributes: { stockLength } as Record<string, number>,
      inputVoltage: null,
      phases: null,
      railMount: false,
      railEdgeOffset: null,
      snappable: false,
      expandable: false,
    };
  }
  const base = {
    kind: input.kind,
    typeId: input.typeId,
    manufacturer: input.manufacturer,
    partNumber: input.partNumber,
    code: input.code,
    description: input.description,
    active: input.active,
    attributes: input.attributes,
    inputVoltage: null as string | null,
    phases: null as 1 | 3 | null,
    railMount: false,
    railEdgeOffset: null as number | null,
    snappable: false,
    expandable: false,
  };
  switch (input.kind) {
    case "STANDARD":
    case "SAFETY":
    case "SAFETY_CONTROLLER":
    case "FUSE":
      return {
        ...base,
        inputVoltage: input.inputVoltage,
        phases: input.phases,
        height: input.height,
        width: input.width,
        depth: input.depth,
        railMount: input.railMount,
        railEdgeOffset: input.railMount ? input.railEdgeOffset : null,
        snappable: input.snappable,
        expandable: input.expandable,
      };
    case "RELAY": {
      const relay = { width: input.width, height: input.height, depth: input.depth };
      const { baseMount, base: relayBase, mountedDepth } = input.attributes;
      const offset = input.railMount ? input.railEdgeOffset : null;
      const electricalColumns = {
        inputVoltage: input.inputVoltage,
        phases: input.phases,
        railMount: input.railMount,
        snappable: input.snappable,
      };
      if (!baseMount || relayBase === null || mountedDepth === null) {
        const attributes: RelayAttributes = {
          baseMount: false,
          relay,
          base: null,
          mountedDepth: null,
          baseRailEdgeOffset: null,
        };
        return { ...base, ...electricalColumns, ...relay, railEdgeOffset: offset, attributes };
      }
      const outline = relayOutline(relay, relayBase);
      const attributes: RelayAttributes = {
        baseMount: true,
        relay,
        base: relayBase,
        mountedDepth,
        baseRailEdgeOffset: offset,
      };
      return {
        ...base,
        ...electricalColumns,
        width: outline.width,
        height: outline.height,
        depth: mountedDepth,
        railEdgeOffset: offset === null ? null : offset + outline.baseTop,
        attributes,
      };
    }
    case "THROUGH_HOLE": {
      const { shape, clearance, flange } = input.attributes;
      const round = shape === "ROUND";
      const attributes: ThroughHoleAttributes = {
        shape,
        clearance,
        flange:
          flange === null
            ? null
            : {
                width: flange.width,
                height: round ? flange.width : (flange.height ?? flange.width),
              },
      };
      return {
        ...base,
        inputVoltage: input.inputVoltage,
        phases: input.phases,
        width: input.width,
        height: round ? input.width : (input.height ?? input.width),
        depth: input.depth,
        attributes,
      };
    }
    case "TERMINAL_BLOCK":
    case "GROUND_TERMINAL":
      return {
        ...base,
        height: input.height,
        width: input.width,
        depth: input.depth,
        railMount: true,
        railEdgeOffset: input.railEdgeOffset,
        snappable: input.snappable,
      };
    case "GUTTER":
      return { ...base, height: 0, width: input.width, depth: input.depth };
  }
}

/** The columns of a catalog row that `componentInputOf` reads. */
export interface ComponentRow {
  kind: ComponentKind;
  typeId: number | null;
  manufacturer: string;
  partNumber: string;
  code: string | null;
  description: string | null;
  inputVoltage: string | null;
  phases: number | null;
  height: number;
  width: number;
  depth: number;
  railMount: boolean;
  railEdgeOffset: number | null;
  snappable: boolean;
  expandable: boolean;
  attributes: unknown;
  active: boolean;
}

/**
 * The input that gives a catalog row: the inverse of `componentColumns`, so that
 * `componentColumns(ComponentInput.parse(componentInputOf(row)))` gives the row's columns back.
 * Used by the catalog export. Throws if a relay's or through-hole part's attributes don't match.
 */
export function componentInputOf(row: ComponentRow): ComponentInput {
  const identity = {
    typeId: row.typeId,
    manufacturer: row.manufacturer,
    partNumber: row.partNumber,
    code: row.code,
    description: row.description,
    active: row.active,
  };
  const electrical = {
    inputVoltage: row.inputVoltage,
    phases: row.phases === 1 ? (1 as const) : row.phases === 3 ? (3 as const) : null,
  };
  const box = { height: row.height, width: row.width, depth: row.depth };
  // Each kind's attributes are checked when the input is parsed again.
  const attributes = (row.attributes ?? {}) as never;
  switch (row.kind) {
    case "STANDARD":
    case "SAFETY":
    case "SAFETY_CONTROLLER":
    case "FUSE": {
      const fields = {
        ...identity,
        ...electrical,
        ...box,
        railMount: row.railMount,
        railEdgeOffset: row.railEdgeOffset,
        snappable: row.snappable,
        expandable: row.expandable,
        attributes,
      };
      if (row.kind === "FUSE") return { kind: "FUSE", ...fields };
      if (row.kind === "SAFETY_CONTROLLER") return { kind: "SAFETY_CONTROLLER", ...fields };
      return row.kind === "SAFETY"
        ? { kind: "SAFETY", ...fields }
        : { kind: "STANDARD", ...fields };
    }
    case "RELAY": {
      const a = RelayAttributes.parse(row.attributes);
      const onBase = a.baseMount && a.base !== null;
      return {
        kind: "RELAY",
        ...identity,
        ...electrical,
        ...a.relay,
        railMount: row.railMount,
        railEdgeOffset: onBase ? a.baseRailEdgeOffset : row.railEdgeOffset,
        snappable: row.snappable,
        attributes: { baseMount: onBase, base: a.base, mountedDepth: a.mountedDepth },
      };
    }
    case "THROUGH_HOLE": {
      const a = ThroughHoleAttributes.parse(row.attributes);
      const round = a.shape === "ROUND";
      return {
        kind: "THROUGH_HOLE",
        ...identity,
        ...electrical,
        width: row.width,
        height: round ? null : row.height,
        depth: row.depth,
        attributes: {
          shape: a.shape,
          clearance: a.clearance,
          flange:
            a.flange === null
              ? null
              : { width: a.flange.width, height: round ? null : a.flange.height },
        },
      };
    }
    case "TERMINAL_BLOCK":
    case "GROUND_TERMINAL": {
      const fields = {
        ...identity,
        ...box,
        railEdgeOffset: row.railEdgeOffset ?? 0,
        snappable: row.snappable,
        attributes,
      };
      return row.kind === "TERMINAL_BLOCK"
        ? { kind: "TERMINAL_BLOCK", ...fields }
        : { kind: "GROUND_TERMINAL", ...fields };
    }
    case "GUTTER":
      return {
        kind: "GUTTER",
        ...identity,
        width: row.width,
        depth: row.depth,
        attributes,
      };
    case "RAIL":
      return { kind: "RAIL", typeId: row.typeId, code: row.code, description: row.description };
  }
}

// ── Output ──

export const ComponentParams = IdParams;

/** A catalog row as the API returns it. `attributes` matches the kind (see the *Attributes schemas). */
export const Component = z.object({
  id: Id,
  kind: ComponentKind,
  typeId: Id.nullable(),
  manufacturer: z.string(),
  partNumber: z.string(),
  code: z.string().nullable(),
  description: z.string().nullable(),
  inputVoltage: z.string().nullable(),
  phases: z.union([z.literal(1), z.literal(3)]).nullable(),
  /** Bounding box as mounted. Rails and gutters: height 0, the length is set per placement. */
  height: NonNegativeUnits,
  width: PositiveUnits,
  depth: NonNegativeUnits,
  railMount: z.boolean(),
  railEdgeOffset: NonNegativeUnits.nullable(),
  snappable: z.boolean(),
  expandable: z.boolean(),
  attributes: z.record(z.string(), z.json()),
  imagePath: z.string().nullable(),
  active: z.boolean(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Component = z.infer<typeof Component>;

/** GET /api/components: every row with its type name and whether anything uses it. */
export const ComponentListItem = Component.extend({
  type: z.string().nullable(),
  inUse: z.boolean(),
});
export type ComponentListItem = z.infer<typeof ComponentListItem>;
export const ComponentList = z.array(ComponentListItem);

/** What an opening shows about the component mounted in it. */
export const ComponentRef = Component.pick({
  id: true,
  kind: true,
  manufacturer: true,
  partNumber: true,
  code: true,
  description: true,
});
export type ComponentRef = z.infer<typeof ComponentRef>;

/** The part shape each kind of hole takes. */
export const HOLE_SHAPE_OF = { ROUND_HOLE: "ROUND", RECT_HOLE: "RECT" } as const satisfies Record<
  string,
  HoleShape
>;
export type HoleKind = keyof typeof HOLE_SHAPE_OF;

/**
 * Whether a part can be newly mounted in a hole: only through-hole parts of the hole's shape
 * (owner, 2026-12-14). Holes that held a Standard, Safety or Fuse part before keep it.
 */
export const fitsHole = (
  part: { kind: ComponentKind; width: number; height: number; attributes: unknown },
  hole: HoleKind,
) => throughHoleOf(part)?.shape === HOLE_SHAPE_OF[hole];

/** Levels of a terminal (ground terminals: always 1; other kinds: 0). */
export function terminalLevels(c: { kind: ComponentKind; attributes: unknown }): number {
  if (c.kind === "GROUND_TERMINAL") return 1;
  if (c.kind !== "TERMINAL_BLOCK") return 0;
  const parsed = TerminalBlockAttributes.safeParse(c.attributes);
  return parsed.success ? parsed.data.levels : 1;
}

/** The end plate a terminal block takes, or null (other kinds, or none in the catalog). */
export function endPlateOf(c: { kind: ComponentKind; attributes: unknown }): EndPlate | null {
  if (c.kind !== "TERMINAL_BLOCK") return null;
  const parsed = TerminalBlockAttributes.safeParse(c.attributes);
  return parsed.success ? parsed.data.endPlate : null;
}

/** Stock length of a rail or gutter (null for other kinds). */
export function stockLength(c: { kind: ComponentKind; attributes: unknown }): number | null {
  if (c.kind !== "RAIL" && c.kind !== "GUTTER") return null;
  const parsed = RailAttributes.safeParse(c.attributes);
  return parsed.success ? parsed.data.stockLength : DEFAULT_STOCK_LENGTH;
}

// ── Cabinet and component types (lookup lists) ──

/** A row of a type list (cabinet types or component types). */
export const CatalogType = z.object({
  id: Id,
  name: z.string(),
  sortOrder: z.number().int(),
  active: z.boolean(),
  /** Component types only: the fill colour of their parts in the editor (null: the kind default). */
  fillColor: z.string().nullable(),
});
export type CatalogType = z.infer<typeof CatalogType>;
export const CatalogTypeListItem = CatalogType.extend({ inUse: z.boolean() });
export type CatalogTypeListItem = z.infer<typeof CatalogTypeListItem>;
export const CatalogTypeList = z.array(CatalogTypeListItem);

export const CatalogTypeKind = z.enum(["cabinet-types", "component-types"]);
export type CatalogTypeKind = z.infer<typeof CatalogTypeKind>;

const TypeName = Text(50);
export const CreateCatalogTypeInput = z.object({
  name: TypeName,
  sortOrder: z.number().int().min(0).max(9999).optional(),
  /** Component types only. */
  fillColor: HexColor.nullable().optional(),
});
export type CreateCatalogTypeInput = z.infer<typeof CreateCatalogTypeInput>;

export const UpdateCatalogTypeInput = z
  .strictObject({
    name: TypeName,
    sortOrder: z.number().int().min(0).max(9999),
    active: z.boolean(),
    /** Component types only; null clears it. */
    fillColor: HexColor.nullable(),
  })
  .partial()
  .refine((t) => Object.keys(t).length > 0, "Nothing to update");
export type UpdateCatalogTypeInput = z.infer<typeof UpdateCatalogTypeInput>;
