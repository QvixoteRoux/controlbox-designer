import { describe, expect, it } from "vitest";
import type { ThroughHoleSize } from "./schemas/component.js";
import {
  crossesDoors,
  defaultWindow,
  defaultBottomPlate,
  defaultWindows,
  faceNeighbours,
  flangeShape,
  faceSize,
  fitsOnFace,
  gridPositions,
  gridWarnings,
  openingShape,
  openingWarnings,
  shapesOverlap,
  shapeWithin,
  type OpeningShape,
} from "./faces.js";

// 600 × 400 × 200 mm cabinet (height × width × depth), in 0.1 mm.
const cabinet = { height: 6000, width: 4000, depth: 2000 };

const rect = (x: number, y: number, width: number, height: number): OpeningShape => ({
  round: false,
  x,
  y,
  width,
  height,
});
const circle = (x: number, y: number, diameter: number): OpeningShape => ({
  round: true,
  x,
  y,
  diameter,
});

describe("faceSize", () => {
  it.each([
    ["FRONT", 4000, 6000],
    ["BACK", 4000, 6000],
    ["LEFT", 2000, 6000],
    ["RIGHT", 2000, 6000],
    ["TOP", 4000, 2000],
    ["BOTTOM", 4000, 2000],
  ] as const)("%s is %d wide and %d high", (face, width, height) => {
    expect(faceSize(cabinet, face)).toEqual({ width, height });
  });
});

describe("faceNeighbours", () => {
  it.each([
    ["FRONT", "TOP", "BOTTOM", "LEFT", "RIGHT"],
    ["BACK", "TOP", "BOTTOM", "RIGHT", "LEFT"],
    ["LEFT", "TOP", "BOTTOM", "BACK", "FRONT"],
    ["RIGHT", "TOP", "BOTTOM", "FRONT", "BACK"],
    ["TOP", "BACK", "FRONT", "LEFT", "RIGHT"],
    ["BOTTOM", "BACK", "FRONT", "RIGHT", "LEFT"],
  ] as const)("%s: %s above, %s below, %s left, %s right", (face, top, bottom, left, right) => {
    expect(faceNeighbours(face)).toEqual({ top, bottom, left, right });
  });

  const opposite = {
    FRONT: "BACK",
    BACK: "FRONT",
    LEFT: "RIGHT",
    RIGHT: "LEFT",
    TOP: "BOTTOM",
    BOTTOM: "TOP",
  } as const;

  it.each(Object.keys(opposite) as (keyof typeof opposite)[])(
    "%s: the four sides around it, opposite edges showing opposite faces",
    (face) => {
      const n = faceNeighbours(face);
      expect(new Set(Object.values(n)).size).toBe(4);
      expect(Object.values(n)).not.toContain(face);
      expect(Object.values(n)).not.toContain(opposite[face]);
      expect(opposite[n.top]).toBe(n.bottom);
      expect(opposite[n.left]).toBe(n.right);
    },
  );
});

describe("openingShape", () => {
  it("is a rectangle for windows and rectangular holes", () => {
    expect(openingShape({ x: 1, y: 2, width: 30, height: 40, diameter: null })).toEqual(
      rect(1, 2, 30, 40),
    );
  });

  it("is a circle for round holes, and for glands from the gland's hole diameter", () => {
    expect(openingShape({ x: 0, y: 0, width: null, height: null, diameter: 225 })).toEqual(
      circle(0, 0, 225),
    );
    expect(
      openingShape({
        x: 5,
        y: 6,
        width: null,
        height: null,
        diameter: null,
        gland: { holeDiameter: 205 },
      }),
    ).toEqual(circle(5, 6, 205));
  });
});

describe("fitsOnFace", () => {
  const front = faceSize(cabinet, "FRONT"); // 4000 × 6000

  it("accepts openings touching the edges", () => {
    // Rectangles from their top-left corner.
    expect(fitsOnFace(rect(0, 0, 4000, 100), front)).toBe(true);
    expect(fitsOnFace(rect(2000, 5900, 2000, 100), front)).toBe(true);
    // Circles from their centre.
    expect(fitsOnFace(circle(100, 100, 200), front)).toBe(true);
    expect(fitsOnFace(circle(3900, 5900, 200), front)).toBe(true);
  });

  it("rejects one sticking out on any side", () => {
    expect(fitsOnFace(rect(-1, 0, 100, 100), front)).toBe(false);
    expect(fitsOnFace(rect(0, -1, 100, 100), front)).toBe(false);
    expect(fitsOnFace(rect(3901, 0, 100, 100), front)).toBe(false);
    expect(fitsOnFace(rect(0, 5901, 100, 100), front)).toBe(false);
    expect(fitsOnFace(circle(99, 3000, 200), front)).toBe(false);
    expect(fitsOnFace(circle(2000, 5901, 200), front)).toBe(false);
  });
});

describe("shapesOverlap", () => {
  it("handles rectangles by their top-left corner, touching edges not overlapping", () => {
    expect(shapesOverlap(rect(0, 0, 100, 100), rect(50, 50, 100, 100))).toBe(true);
    expect(shapesOverlap(rect(0, 0, 100, 100), rect(100, 0, 100, 100))).toBe(false);
    expect(shapesOverlap(rect(0, 0, 100, 100), rect(0, 100, 100, 100))).toBe(false);
    expect(shapesOverlap(rect(50, 50, 100, 100), rect(0, 0, 100, 100))).toBe(true);
  });

  it("handles circles", () => {
    expect(shapesOverlap(circle(0, 0, 100), circle(99, 0, 100))).toBe(true);
    expect(shapesOverlap(circle(0, 0, 100), circle(100, 0, 100))).toBe(false);
  });

  it("handles a circle near a rectangle's corner", () => {
    // Rectangle 0…100 both ways; bottom-right corner at (100, 100).
    // Circle centre 35, 35 past that corner: ≈ 49.5 away, inside r = 50 → overlaps.
    expect(shapesOverlap(rect(0, 0, 100, 100), circle(135, 135, 100))).toBe(true);
    // Diagonal distance ≈ 49.5 > r = 40 → clear, though the bounding boxes overlap.
    expect(shapesOverlap(circle(135, 135, 80), rect(0, 0, 100, 100))).toBe(false);
    // Circle inside the rectangle.
    expect(shapesOverlap(circle(50, 50, 20), rect(0, 0, 100, 100))).toBe(true);
  });
});

describe("openingWarnings", () => {
  it("flags openings outside their face and overlaps on the same face only", () => {
    const openings = [
      { id: 1, face: "FRONT" as const, x: 0, y: 0, width: 1000, height: 1000, diameter: null },
      { id: 2, face: "FRONT" as const, x: 1100, y: 500, width: null, height: null, diameter: 300 },
      { id: 3, face: "BACK" as const, x: 0, y: 0, width: 1000, height: 1000, diameter: null },
      { id: 4, face: "LEFT" as const, x: 1900, y: 500, width: null, height: null, diameter: 300 },
    ];

    const w = openingWarnings(cabinet, openings);

    expect(w.get(1)).toEqual({ outside: false, overlaps: [2], acrossDoors: false });
    expect(w.get(2)).toEqual({ outside: false, overlaps: [1], acrossDoors: false });
    expect(w.get(3)).toEqual({ outside: false, overlaps: [], acrossDoors: false });
    // LEFT is 2000 wide: 1900 + 150 > 2000.
    expect(w.get(4)).toEqual({ outside: true, overlaps: [], acrossDoors: false });
  });
});

describe("bottom plate", () => {
  // The default on the 400 × 200 mm bottom face: 280 × 140 mm, centred, 10 mm corners.
  const plate = defaultBottomPlate(cabinet);
  const plateShape = rect(600, 300, 2800, 1400);
  const rounded = { round: false as const, x: 600, y: 300, width: 2800, height: 1400, radius: 100 };

  it("is 70 % of the bottom face each way, centred, with 10 mm corners", () => {
    expect(plate).toEqual({
      kind: "BOTTOM_PLATE",
      face: "BOTTOM",
      x: 600,
      y: 300,
      width: 2800,
      height: 1400,
      cornerRadius: 100,
      label: null,
    });
    // A plate too small for 10 mm corners gets half its shorter side.
    expect(defaultBottomPlate({ width: 400, depth: 200 }).cornerRadius).toBe(70);
  });

  it("has rounded corners in its shape", () => {
    expect(openingShape({ ...plate, diameter: null })).toEqual(rounded);
    expect(openingShape({ ...plate, diameter: null, cornerRadius: 0 })).toEqual(plateShape);
  });

  it("doesn't overlap what sits in a rounded-off corner", () => {
    // 2 mm hole 2 mm in from the corner: inside the square, outside the arc.
    expect(shapesOverlap(circle(620, 320, 20), plateShape)).toBe(true);
    expect(shapesOverlap(circle(620, 320, 20), rounded)).toBe(false);
    expect(shapesOverlap(rect(560, 260, 50, 50), rounded)).toBe(false);
    expect(shapesOverlap(circle(2000, 1000, 200), rounded)).toBe(true);
  });

  it("tells holes wholly on the plate from ones crossing its edge", () => {
    expect(shapeWithin(circle(2000, 1000, 200), rounded)).toBe(true);
    expect(shapeWithin(circle(700, 1000, 200), rounded)).toBe(true); // touching the edge
    expect(shapeWithin(circle(650, 1000, 200), rounded)).toBe(false);
    // Fits the square corner but not the rounded one.
    expect(shapeWithin(circle(620, 320, 20), rounded)).toBe(false);
    expect(shapeWithin(rect(1000, 500, 500, 300), rounded)).toBe(true);
    expect(shapeWithin(rect(600, 300, 100, 100), rounded)).toBe(false);
    // A hole bigger than the corner arcs only needs to clear the straight edges.
    expect(shapeWithin(circle(900, 600, 600), rounded)).toBe(true);
  });

  it("warns only for holes crossing the plate's edge, on both", () => {
    const hole = (id: number, x: number, y: number) => ({
      id,
      kind: "ROUND_HOLE",
      face: "BOTTOM" as const,
      x,
      y,
      width: null,
      height: null,
      diameter: 200,
    });
    const openings = [
      { id: 1, ...plate, diameter: null },
      hole(2, 2000, 1000), // on the plate
      hole(3, 300, 1000), // beside it
      hole(4, 600, 1000), // across its left edge
      { id: 5, ...plate, x: 3000, diameter: null }, // a second plate over the first
    ];
    const w = openingWarnings(cabinet, openings);
    expect(w.get(1)?.overlaps).toEqual([4, 5]);
    expect(w.get(2)?.overlaps).toEqual([]);
    expect(w.get(3)?.overlaps).toEqual([]);
    expect(w.get(4)?.overlaps).toEqual([1]);
    expect(w.get(5)?.overlaps).toEqual([1]);
  });
});

describe("through-hole parts", () => {
  // A 22 mm pushbutton (+ 0.5 mm clearance) with a 30 mm bezel, and a 100 × 80 mm HMI
  // (+ 1 mm) with a 120 × 100 mm front frame.
  const button: ThroughHoleSize = {
    shape: "ROUND" as const,
    cut: { width: 225, height: 225 },
    flange: { width: 300, height: 300 },
  };
  const hmi: ThroughHoleSize = {
    shape: "RECT" as const,
    cut: { width: 1010, height: 810 },
    flange: { width: 1200, height: 1000 },
  };
  const hole = (
    id: number,
    x: number,
    y: number,
    throughHole: ThroughHoleSize,
    face = "FRONT" as const,
  ) => ({
    id,
    kind: throughHole.shape === "ROUND" ? "ROUND_HOLE" : "RECT_HOLE",
    face,
    x,
    y,
    width: null,
    height: null,
    diameter: null,
    throughHole,
  });

  it("cut the part's hole: round by its centre, rectangular by its top-left corner", () => {
    expect(openingShape(hole(1, 500, 500, button))).toEqual(circle(500, 500, 225));
    expect(openingShape(hole(1, 500, 500, hmi))).toEqual(rect(500, 500, 1010, 810));
  });

  it("centre the flange on the hole", () => {
    expect(flangeShape(hole(1, 500, 500, button))).toEqual(circle(500, 500, 300));
    expect(flangeShape(hole(1, 500, 500, hmi))).toEqual(rect(405, 405, 1200, 1000));
    expect(flangeShape(hole(1, 500, 500, { ...button, flange: null }))).toBeNull();
  });

  it("warn when flanges cover each other or another hole, or stick out past the face", () => {
    const w = openingWarnings(cabinet, [
      hole(1, 500, 500, button),
      hole(2, 800, 500, button), // 30 mm from hole 1: the bezels only touch
      hole(3, 1030, 500, button), // 23 mm from hole 2: the bezels overlap, the cuts don't
      { id: 4, face: "FRONT" as const, x: 1100, y: 300, width: 100, height: 100, diameter: null }, // under hole 3's bezel, clear of its cut
      hole(5, 140, 2000, button), // bezel crosses the left edge, the cut doesn't
    ]);
    expect(w.get(1)?.overlaps).toEqual([]);
    expect(w.get(2)?.overlaps).toEqual([3]);
    expect(w.get(3)?.overlaps).toEqual([2, 4]);
    expect(w.get(4)?.overlaps).toEqual([3]);
    expect(w.get(5)?.outside).toBe(true);
  });

  it("on a bottom plate, only the cut counts against the plate's edge", () => {
    const plate = { id: 1, ...defaultBottomPlate(cabinet), diameter: null };
    // The cut (centre 72 mm, radius 11.25 mm) is on the plate; the bezel crosses its edge at 60 mm.
    const w = openingWarnings(cabinet, [plate, hole(2, 720, 1000, button, "BOTTOM" as never)]);
    expect(w.get(1)?.overlaps).toEqual([]);
    expect(w.get(2)?.overlaps).toEqual([]);
  });
});

describe("gridPositions", () => {
  it("starts at the first hole and grows right and down (+y), row by row", () => {
    expect(
      gridPositions({ x: 200, y: 300, columns: 3, rows: 2, pitchX: 300, pitchY: 400 }),
    ).toEqual([
      { x: 200, y: 300 },
      { x: 500, y: 300 },
      { x: 800, y: 300 },
      { x: 200, y: 700 },
      { x: 500, y: 700 },
      { x: 800, y: 700 },
    ]);
  });

  it("puts a single hole exactly at (x, y), whatever the pitch", () => {
    expect(gridPositions({ x: 50, y: 70, columns: 1, rows: 1, pitchX: 0, pitchY: 0 })).toEqual([
      { x: 50, y: 70 },
    ]);
  });

  it("keeps the exact pitch between neighbours", () => {
    const xs = gridPositions({ x: 0, y: 0, columns: 3, rows: 1, pitchX: 255, pitchY: 0 }).map(
      (p) => p.x,
    );
    expect(xs).toEqual([0, 255, 510]);
  });
});

describe("gridWarnings", () => {
  const bottom = faceSize(cabinet, "BOTTOM"); // 4000 × 2000
  const at = { x: 500, y: 500 };

  it("flags a pitch smaller than the hole, per direction, only with more than one hole", () => {
    expect(
      gridWarnings({ ...at, columns: 3, rows: 1, pitchX: 200, pitchY: 0 }, 205, bottom),
    ).toEqual({ overlapX: true, overlapY: false, outside: false });
    expect(
      gridWarnings({ ...at, columns: 1, rows: 2, pitchX: 0, pitchY: 205 }, 205, bottom),
    ).toEqual({ overlapX: false, overlapY: false, outside: false });
    expect(
      gridWarnings({ ...at, columns: 2, rows: 2, pitchX: 300, pitchY: 100 }, 205, bottom),
    ).toEqual({ overlapX: false, overlapY: true, outside: false });
  });

  it("flags an array that runs off the face", () => {
    // From x = 50 mm, 10 columns 45 mm apart reach x = 455 mm: past the 400 mm width.
    expect(
      gridWarnings({ ...at, columns: 10, rows: 1, pitchX: 450, pitchY: 0 }, 205, bottom).outside,
    ).toBe(true);
    // A first hole on the top-left corner sticks out up and left.
    expect(
      gridWarnings({ x: 0, y: 0, columns: 1, rows: 1, pitchX: 0, pitchY: 0 }, 205, bottom).outside,
    ).toBe(true);
  });
});

describe("defaultWindow", () => {
  it("is centred on FRONT at half the door size, placed by its top-left corner", () => {
    expect(defaultWindow({ width: 4000, height: 6000 })).toEqual({
      kind: "WINDOW",
      face: "FRONT",
      x: 1000,
      y: 1500,
      width: 2000,
      height: 3000,
      label: null,
    });
  });

  it("rounds odd sizes to whole units", () => {
    expect(defaultWindow({ width: 4001, height: 6001 })).toMatchObject({
      x: 1000,
      y: 1500,
      width: 2001,
      height: 3001,
    });
  });
});

describe("two doors", () => {
  const twoDoors = { ...cabinet, doors: 2 };

  it("put one window in the middle of each door", () => {
    const [left, right] = defaultWindows({ width: 4000, height: 6000, doors: 2 });
    expect(left).toMatchObject({ x: 500, y: 1500, width: 1000, height: 3000 });
    expect(right).toMatchObject({ x: 2500, y: 1500, width: 1000, height: 3000 });
    expect(defaultWindows({ width: 4000, height: 6000 })).toEqual([defaultWindow(cabinet)]);
  });

  it("flag FRONT openings across the middle, not ones touching it", () => {
    expect(crossesDoors(rect(1900, 0, 200, 100), twoDoors)).toBe(true);
    expect(crossesDoors(rect(1800, 0, 200, 100), twoDoors)).toBe(false);
    expect(crossesDoors({ round: true, x: 2000, y: 500, diameter: 225 }, twoDoors)).toBe(true);
    expect(crossesDoors(rect(1900, 0, 200, 100), cabinet)).toBe(false);
  });

  it("only warn on FRONT", () => {
    const openings = [
      {
        id: 1,
        face: "FRONT" as const,
        kind: "RECT_HOLE" as const,
        x: 1900,
        y: 0,
        width: 200,
        height: 100,
        diameter: null,
        gland: null,
      },
      {
        id: 2,
        face: "BACK" as const,
        kind: "RECT_HOLE" as const,
        x: 1900,
        y: 0,
        width: 200,
        height: 100,
        diameter: null,
        gland: null,
      },
    ];
    const w = openingWarnings(twoDoors, openings);
    expect(w.get(1)?.acrossDoors).toBe(true);
    expect(w.get(2)?.acrossDoors).toBe(false);
  });
});
