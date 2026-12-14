import type { CatalogImportPreview, CatalogRowDiff } from "@cabinet-planner/shared";
import { describe, expect, it } from "vitest";
import { changeText, defaultTicked, selectionOf, tick, tickedCount } from "./importSelection";

const row = (
  index: number,
  label: string,
  status: CatalogRowDiff["status"],
  requires: string[] = [],
): CatalogRowDiff => ({
  index,
  label,
  status,
  changes: [],
  errors: [],
  requires,
});

const preview: CatalogImportPreview = {
  token: "t",
  exportedAt: "2026-12-04T12:00:00.000Z",
  componentTypes: [row(0, "Contactors", "new"), row(1, "Relays", "same")],
  cabinetTypes: [row(0, "Wall", "changed")],
  cableGlands: [row(0, "M20", "error")],
  components: [row(0, "Acme K-9", "new", ["Contactors"]), row(1, "Acme R-1", "changed")],
};

describe("import ticks", () => {
  it("ticks new rows only", () => {
    expect(selectionOf(defaultTicked(preview))).toEqual({
      componentTypes: [0],
      cabinetTypes: [],
      cableGlands: [],
      components: [0],
    });
  });

  it("brings a component's new type along, and drops components with their type", () => {
    const none = tick(preview, defaultTicked(preview), "componentTypes", [0], false);
    expect(selectionOf(none)).toMatchObject({ componentTypes: [], components: [] });

    const again = tick(preview, none, "components", [0, 1], true);
    expect(selectionOf(again)).toMatchObject({ componentTypes: [0], components: [0, 1] });
    expect(tickedCount(again)).toBe(3);
  });
});

describe("changeText", () => {
  it("shows lengths in mm, yes / no, and pictures in words", () => {
    expect(changeText({ field: "width", from: 999, to: 450 })).toBe("width: 99.9 mm → 45 mm");
    expect(changeText({ field: "attributes.base.depth", from: 600, to: 650 })).toBe(
      "base depth: 60 mm → 65 mm",
    );
    expect(changeText({ field: "active", from: true, to: false })).toBe("active: yes → no");
    expect(changeText({ field: "description", from: "Mine", to: null })).toBe(
      "description: Mine → none",
    );
    expect(changeText({ field: "image", from: null, to: "a.png" })).toBe(
      "picture: none → a picture",
    );
    expect(changeText({ field: "image", from: "a.png", to: "b.png" })).toBe("picture: replaced");
  });
});
