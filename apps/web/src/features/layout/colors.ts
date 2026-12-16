import type { ComponentKind, TerminalColor } from "@cabinet-planner/shared";
import type { MantineTheme } from "@mantine/core";

/** Outline / fill colour per kind (parts are drawn as coloured outlines, no pictures). */
export function kindColors(theme: MantineTheme, dark: boolean) {
  const c = theme.colors;
  const by: Record<ComponentKind, string> = {
    STANDARD: c.blue[dark ? 4 : 6],
    SAFETY: c.yellow[dark ? 4 : 7],
    SAFETY_CONTROLLER: c.grape[dark ? 4 : 6],
    FUSE: c.orange[dark ? 4 : 6],
    RELAY: c.violet[dark ? 4 : 6],
    /** Never on the platen; the colour of their holes and flanges on cabinet faces. */
    THROUGH_HOLE: c.cyan[dark ? 4 : 7],
    TERMINAL_BLOCK: c.gray[dark ? 4 : 6],
    GROUND_TERMINAL: c.green[dark ? 5 : 7],
    GUTTER: c.gray[dark ? 6 : 5],
    RAIL: c.gray[dark ? 3 : 7],
  };
  // Real housing colours (not themed), with a caption colour that reads on each.
  const terminal: Record<TerminalColor, { fill: string; text: string }> = {
    LIGHT_GREY: { fill: "#d4d4d4", text: "#222" },
    DARK_GREY: { fill: "#5c5c5c", text: "#fff" },
    BEIGE: { fill: "#d9c9a3", text: "#222" },
    RED: { fill: c.red[7], text: "#fff" },
    GREEN: { fill: c.green[7], text: "#fff" },
    BLUE: { fill: c.blue[7], text: "#fff" },
    YELLOW: { fill: c.yellow[4], text: "#222" },
  };
  return {
    kind: by,
    terminal,
    /** Bridges (cross-connectors) across a strip. */
    bridge: c.orange[6],
    groundGreen: c.green[6],
    groundYellow: c.yellow[5],
    platen: dark ? c.dark[5] : c.gray[0],
    platenEdge: dark ? c.dark[1] : c.gray[7],
    grid: dark ? c.dark[4] : c.gray[2],
    gridMajor: dark ? c.dark[3] : c.gray[3],
    text: dark ? c.dark[0] : c.gray[9],
    warn: c.red[6],
    selected: c.blue[5],
    guide: c.pink[6],
    /** Dimension lines (rails and gutters). */
    dimension: dark ? c.teal[4] : c.teal[8],
    background: dark ? c.dark[7] : c.gray[2],
  };
}

/** Dark or white text, whichever reads better on a "#rrggbb" fill. */
export function textOn(fill: string) {
  const channel = (i: number) => {
    const c = parseInt(fill.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance > 0.18 ? "#222" : "#fff"; // the WCAG contrast crossover
}

/** "#rgb" or "#rrggbb" → [r, g, b] (0–255). */
function toRgb(hex: string) {
  const full = hex.length === 4 ? `#${[...hex.slice(1)].map((d) => d + d).join("")}` : hex;
  return [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16));
}
const toHex = (rgb: number[]) =>
  `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** `top` laid over `under` at `alpha` (0–1), as one solid "#rrggbb". */
export function blend(top: string, under: string, alpha: number) {
  const a = toRgb(top);
  const b = toRgb(under);
  return toHex(a.map((v, i) => v * alpha + b[i]! * (1 - alpha)));
}

/** One stripe pair of the warning fill, in screen pixels (drawn at 2× for sharp edges). */
export const STRIPE_TILE = 12;
const stripeTiles = new Map<string, HTMLCanvasElement>();

/**
 * A tile of 45° stripes, `a` and `b` alternating at equal widths, that repeats without seams:
 * the warning fill of a platen part (guidelines/data-model.md). Cached per colour pair.
 */
export function stripeTile(a: string, b: string) {
  const key = `${a}|${b}`;
  let tile = stripeTiles.get(key);
  if (!tile) {
    const size = STRIPE_TILE * 2;
    tile = document.createElement("canvas");
    tile.width = size;
    tile.height = size;
    const ctx = tile.getContext("2d")!;
    ctx.fillStyle = a;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = b;
    ctx.lineWidth = size / (2 * Math.SQRT2);
    for (const offset of [-size, 0, size]) {
      ctx.beginPath();
      ctx.moveTo(offset - size, 2 * size);
      ctx.lineTo(offset + 2 * size, -size);
      ctx.stroke();
    }
    stripeTiles.set(key, tile);
  }
  // Konva's types say image, but it hands the pattern to the canvas `createPattern()`, which
  // takes a canvas just as well.
  return tile as unknown as HTMLImageElement;
}
