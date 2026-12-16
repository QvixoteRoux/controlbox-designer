import { describe, expect, it } from "vitest";
import { blend, textOn } from "./colors";

describe("textOn", () => {
  it("writes dark text on light fills and white text on dark ones", () => {
    expect(textOn("#ffec99")).toBe("#222");
    expect(textOn("#a5d8ff")).toBe("#222");
    expect(textOn("#1c3d8f")).toBe("#fff");
    expect(textOn("#000000")).toBe("#fff");
  });
});

describe("blend", () => {
  it("lays one colour over another as a solid colour", () => {
    expect(blend("#ffffff", "#000000", 0.5)).toBe("#808080");
    expect(blend("#ff0000", "#0000ff", 1)).toBe("#ff0000");
    expect(blend("#ff0000", "#0000ff", 0)).toBe("#0000ff");
  });

  it("reads short colour codes, like the caption colours", () => {
    expect(blend("#222", "#ffffff", 1)).toBe("#222222");
    expect(blend("#fff", "#000", 0.2)).toBe("#333333");
  });
});
