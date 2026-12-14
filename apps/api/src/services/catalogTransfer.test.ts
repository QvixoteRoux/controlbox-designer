import { CATALOG_FILE_FORMAT, CATALOG_FILE_VERSION } from "@cabinet-planner/shared";
import { describe, expect, it } from "vitest";
import { PENDING_IMPORT_MS, PendingImports, type CatalogUpload } from "./catalogTransfer.js";

const upload: CatalogUpload = {
  file: {
    format: CATALOG_FILE_FORMAT,
    version: CATALOG_FILE_VERSION,
    exportedAt: "2026-12-04T12:00:00.000Z",
    componentTypes: [],
    cabinetTypes: [],
    cableGlands: [],
    components: [],
  },
  images: new Map(),
};

describe("PendingImports", () => {
  it("keeps an upload for 15 minutes", () => {
    let now = 0;
    const pending = new PendingImports(() => now);
    const token = pending.add(upload);

    now = PENDING_IMPORT_MS - 1;
    expect(pending.get(token)).toMatchObject(upload);
    now = PENDING_IMPORT_MS;
    expect(() => pending.get(token)).toThrow(/expired/);
  });

  it("keeps at most five uploads, dropping the oldest", () => {
    const pending = new PendingImports();
    const tokens = Array.from({ length: 6 }, () => pending.add(upload));

    expect(() => pending.get(tokens[0]!)).toThrow(/expired/);
    expect(pending.get(tokens[5]!)).toMatchObject(upload);
  });
});
