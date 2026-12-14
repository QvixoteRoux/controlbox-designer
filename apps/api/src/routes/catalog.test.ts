import {
  ApiErrorBody,
  CATALOG_JSON,
  CatalogFile,
  CatalogImportPreview,
  CatalogImportResult,
  ComponentListItem,
  type CatalogImportSelection,
} from "@cabinet-planner/shared";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addCabinetContent } from "../../test/fixtures.js";
import { addUser, buildTestApp, db, login, resetDb } from "../../test/helpers.js";
import { createInitialRevision } from "../services/revisions.js";

let app: Awaited<ReturnType<typeof buildTestApp>>;
beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(() => app.close());

type Cookies = Record<string, string>;
let catalog: Cookies;
let viewer: Cookies;

beforeEach(async () => {
  await resetDb();
  await addUser("catalog", { role: "DESIGNER", canProjects: false, canComponents: true });
  await addUser("viewer");
  catalog = await login(app, "catalog");
  viewer = await login(app, "viewer");
});

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("a picture"),
]);
const pictureName = (data: Buffer, ext = "png") =>
  `${createHash("sha256").update(data).digest("hex")}.${ext}`;

const none: CatalogImportSelection = {
  componentTypes: [],
  cabinetTypes: [],
  cableGlands: [],
  components: [],
};

async function api(
  cookies: Cookies,
  method: "GET" | "POST" | "PUT",
  url: string,
  payload?: object,
) {
  return app.inject({ method, url, cookies, ...(payload && { payload }) });
}

/** A small catalog: a type with a colour, a cabinet type, a gland, a contactor and a relay, two pictures. */
async function seedCatalog() {
  const type = await db.componentType.create({
    data: { name: "Contactors", sortOrder: 2, fillColor: "#ff8800" },
  });
  await db.cabinetType.create({ data: { name: "Wall", sortOrder: 1, active: false } });
  const gland = await db.cableGland.create({ data: { size: "M20", holeDiameter: 205 } });
  const contactor = await api(catalog, "POST", "/api/components", {
    kind: "STANDARD",
    typeId: type.id,
    manufacturer: "Acme",
    partNumber: "K-9",
    code: "C-1",
    height: 900,
    width: 450,
    depth: 800,
    railMount: true,
    railEdgeOffset: 200,
  });
  const relay = await api(catalog, "POST", "/api/components", {
    kind: "RELAY",
    manufacturer: "Acme",
    partNumber: "R-1",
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
  });
  expect(contactor.statusCode, contactor.body).toBe(201);
  expect(relay.statusCode, relay.body).toBe(201);
  const id = ComponentListItem.parse(contactor.json()).id;
  for (const url of [`/api/components/${id}/image`, `/api/cable-glands/${gland.id}/image`]) {
    const res = await app.inject({
      method: "PUT",
      url,
      cookies: catalog,
      headers: { "content-type": "image/png" },
      payload: PNG,
    });
    expect(res.statusCode, res.body).toBe(200);
  }
}

async function exportZip(cookies = viewer) {
  const res = await api(cookies, "GET", "/api/catalog/export");
  expect(res.statusCode, res.body).toBe(200);
  return res;
}

function readZip(zip: Buffer) {
  const files = unzipSync(zip);
  return { files, json: CatalogFile.parse(JSON.parse(strFromU8(files[CATALOG_JSON]!))) };
}

const preview = (zip: Buffer | Uint8Array, cookies = catalog) =>
  app.inject({
    method: "POST",
    url: "/api/catalog/import/preview",
    cookies,
    headers: { "content-type": "application/zip" },
    payload: Buffer.from(zip),
  });

async function previewOk(zip: Buffer | Uint8Array) {
  const res = await preview(zip);
  expect(res.statusCode, res.body).toBe(200);
  return CatalogImportPreview.parse(res.json());
}

const apply = (token: string, selection: Partial<CatalogImportSelection>) =>
  api(catalog, "POST", `/api/catalog/import/${token}`, { ...none, ...selection });

/** Every new or changed row of a preview. */
const everything = (p: CatalogImportPreview): CatalogImportSelection => ({
  componentTypes: applicable(p.componentTypes),
  cabinetTypes: applicable(p.cabinetTypes),
  cableGlands: applicable(p.cableGlands),
  components: applicable(p.components),
});
const applicable = (rows: CatalogImportPreview["components"]) =>
  rows.filter((r) => r.status === "new" || r.status === "changed").map((r) => r.index);

const zipOf = (file: object, pictures: Record<string, Buffer> = {}) =>
  zipSync({
    [CATALOG_JSON]: strToU8(JSON.stringify(file)),
    ...Object.fromEntries(Object.entries(pictures).map(([n, d]) => [`images/${n}`, d])),
  });

describe("catalog export", () => {
  it("gives any signed-in user the whole catalog as a ZIP, the DIN rail left out", async () => {
    await seedCatalog();

    const res = await exportZip();

    expect(res.headers["content-type"]).toBe("application/zip");
    expect(res.headers["content-disposition"]).toMatch(
      /^attachment; filename="catalog-\d{4}-\d{2}-\d{2}\.zip"$/,
    );
    const { files, json } = readZip(res.rawPayload);
    expect(json.componentTypes).toEqual([
      { name: "Contactors", sortOrder: 2, active: true, fillColor: "#ff8800" },
    ]);
    expect(json.cabinetTypes).toEqual([{ name: "Wall", sortOrder: 1, active: false }]);
    expect(json.cableGlands).toEqual([
      { size: "M20", holeDiameter: 205, active: true, image: pictureName(PNG) },
    ]);
    expect(json.components.map((c) => [c.kind, c.partNumber, c.type, c.image])).toEqual([
      ["STANDARD", "K-9", "Contactors", pictureName(PNG)],
      ["RELAY", "R-1", null, null],
    ]);
    // The same picture twice is stored once.
    expect(Object.keys(files).sort()).toEqual([CATALOG_JSON, `images/${pictureName(PNG)}`]);
    expect(Buffer.from(files[`images/${pictureName(PNG)}`]!).equals(PNG)).toBe(true);
  });

  it("needs a login", async () => {
    expect((await app.inject({ method: "GET", url: "/api/catalog/export" })).statusCode).toBe(401);
  });
});

describe("catalog import", () => {
  it("copies a catalog into an empty one: exporting again gives the same file", async () => {
    await seedCatalog();
    const first = readZip((await exportZip()).rawPayload);
    const zip = (await exportZip()).rawPayload;
    await resetDb();
    await addUser("catalog", { role: "DESIGNER", canProjects: false, canComponents: true });
    catalog = await login(app, "catalog");

    const p = await previewOk(zip);
    expect(
      [p.componentTypes, p.cabinetTypes, p.cableGlands, p.components].flat().map((r) => r.status),
    ).toEqual(["new", "new", "new", "new", "new"]);
    expect(p.components[0]!.requires).toEqual(["Contactors"]);
    const res = await apply(p.token, everything(p));

    expect(res.statusCode, res.body).toBe(200);
    expect(CatalogImportResult.parse(res.json())).toEqual({
      added: { componentTypes: 1, cabinetTypes: 1, cableGlands: 1, components: 2 },
      updated: { componentTypes: 0, cabinetTypes: 0, cableGlands: 0, components: 0 },
      imagesSaved: 2,
      problems: [],
    });
    const again = readZip((await exportZip(catalog)).rawPayload);
    expect({ ...again.json, exportedAt: "" }).toEqual({ ...first.json, exportedAt: "" });
    expect(Object.keys(again.files).sort()).toEqual(Object.keys(first.files).sort());
  });

  it("finds nothing to do when importing the catalog's own export", async () => {
    await seedCatalog();

    const p = await previewOk((await exportZip()).rawPayload);

    const statuses = [p.componentTypes, p.cabinetTypes, p.cableGlands, p.components].flat();
    expect(statuses.every((r) => r.status === "same")).toBe(true);
  });

  it("updates only the changed rows that are ticked, and never deletes", async () => {
    await seedCatalog();
    const zip = (await exportZip()).rawPayload;
    await db.component.updateMany({ where: { partNumber: "K-9" }, data: { width: 999 } });
    await db.component.updateMany({ where: { partNumber: "R-1" }, data: { description: "Mine" } });
    await db.cableGland.create({ data: { size: "M25", holeDiameter: 255 } });

    const p = await previewOk(zip);
    expect(p.components.map((r) => [r.label, r.status, r.changes])).toEqual([
      ["Acme K-9", "changed", [{ field: "width", from: 999, to: 450 }]],
      ["Acme R-1", "changed", [{ field: "description", from: "Mine", to: null }]],
    ]);
    const res = await apply(p.token, { components: [0] });

    expect(res.statusCode, res.body).toBe(200);
    expect(CatalogImportResult.parse(res.json()).updated.components).toBe(1);
    const parts = await db.component.findMany({ orderBy: { partNumber: "asc" } });
    expect(parts.map((c) => [c.partNumber, c.width, c.description])).toEqual([
      ["K-9", 450, null],
      ["R-1", 130 + 30, "Mine"], // relay outline: the wider base
      ["TS35x7.5", 350, expect.any(String) as string],
    ]);
    // The picture didn't change, so the component keeps its stored key.
    expect(parts[0]!.imagePath).toMatch(/^components\//);
    expect(await db.cableGland.count()).toBe(2);
  });

  it("shows a component in use that would change kind as an error", async () => {
    const userId = (await addUser("designer", { role: "DESIGNER" })).id;
    const project = await db.project.create({
      data: { name: "P", customer: "C", createdById: userId },
    });
    const machine = await db.machine.create({
      data: { projectId: project.id, name: "M", createdById: userId },
    });
    await addCabinetContent((await createInitialRevision(db, machine.id, userId)).id);
    const { json } = readZip((await exportZip()).rawPayload);
    const k = json.components.findIndex((c) => c.partNumber.startsWith("K-"));
    json.components[k] = { ...json.components[k]!, kind: "SAFETY" };

    const p = await previewOk(zipOf(json));

    expect(p.components[k]).toMatchObject({
      status: "error",
      errors: ["It's in use, so its kind can't change"],
    });
    expect((await apply(p.token, { components: [k] })).statusCode).toBe(409);
  });

  it("refuses a picture that doesn't match its name", async () => {
    await seedCatalog();
    const { json } = readZip((await exportZip()).rawPayload);
    await resetDb();
    await addUser("catalog", { role: "DESIGNER", canProjects: false, canComponents: true });
    catalog = await login(app, "catalog");

    const p = await previewOk(
      zipOf(json, { [pictureName(PNG)]: Buffer.concat([PNG, Buffer.from("x")]) }),
    );

    expect(p.cableGlands[0]!.errors).toEqual(["Its picture is missing from the file"]);
  });

  it("refuses files that aren't catalog exports", async () => {
    const message = async (zip: Buffer | Uint8Array) => {
      const res = await preview(zip);
      expect(res.statusCode).toBe(400);
      return ApiErrorBody.parse(res.json()).message;
    };
    const { json } = readZip((await exportZip()).rawPayload);

    expect(await message(Buffer.from("not a zip"))).toMatch(/isn't a ZIP/);
    expect(await message(zipSync({ "other.txt": strToU8("hi") }))).toMatch(/no catalog.json/);
    expect(await message(zipOf({ ...json, version: 2 }))).toMatch(/another version/);
  });

  it("refuses rows that can't be applied, and expired imports", async () => {
    await seedCatalog();
    const p = await previewOk((await exportZip()).rawPayload);

    const same = await apply(p.token, { cableGlands: [0] });
    expect(same.statusCode).toBe(409);
    expect(ApiErrorBody.parse(same.json()).message).toMatch(/M20 can't be applied \(same\)/);

    const unknown = await apply("00000000-0000-4000-8000-000000000000", {});
    expect(unknown.statusCode).toBe(410);
  });

  it("forgets an import once it's applied", async () => {
    const { json } = readZip((await exportZip()).rawPayload);
    json.cabinetTypes = [{ name: "Floor", sortOrder: 0, active: true }];
    const p = await previewOk(zipOf(json));

    expect((await apply(p.token, { cabinetTypes: [0] })).statusCode).toBe(200);
    expect((await apply(p.token, { cabinetTypes: [0] })).statusCode).toBe(410);
  });

  it("needs the Components permission", async () => {
    const zip = (await exportZip()).rawPayload;
    expect((await preview(zip, viewer)).statusCode).toBe(403);
    const p = await previewOk(zip);
    const res = await app.inject({
      method: "POST",
      url: `/api/catalog/import/${p.token}`,
      cookies: viewer,
      payload: none,
    });
    expect(res.statusCode).toBe(403);
  });
});
