import {
  CATALOG_FILE_FORMAT,
  CATALOG_FILE_VERSION,
  CATALOG_IMAGES_DIR,
  CATALOG_JSON,
  CATALOG_TABLES,
  CatalogFile,
  CatalogImageName,
  catalogComponentEntry,
  checkCatalogSelection,
  componentColumns,
  componentKey,
  diffCatalog,
  isBuiltIn,
  readCatalogComponent,
  type CatalogDiff,
  type CatalogImportResult,
  type CatalogImportSelection,
  type CatalogTable,
} from "@cabinet-planner/shared";
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { createHash, randomUUID } from "node:crypto";
import { HttpError } from "../errors.js";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import {
  extOf,
  MAX_IMAGE_BYTES,
  newImageKey,
  sniffImage,
  type ImageFolder,
  type ImageStore,
} from "../images.js";

// Catalog export / import (projectnotes/plans/2026-12-04-catalog-export-import.md).
// Export: catalog.json plus each picture once, named by its SHA-256. Import: the upload is
// unpacked and checked, compared with the database (diffCatalog), and kept for a short while
// under a token; the apply request then names the rows to apply. Nothing is ever deleted.

/** Largest ZIP accepted for import. */
export const MAX_CATALOG_ZIP_BYTES = 200 * 1024 * 1024;
/** Largest catalog.json inside it. */
const MAX_JSON_BYTES = 50 * 1024 * 1024;
/** How long an unpacked upload waits for its apply request. */
export const PENDING_IMPORT_MS = 15 * 60 * 1000;
/** Uploads kept at once; the oldest is dropped beyond this. */
const MAX_PENDING_IMPORTS = 5;

const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

/** The current catalog in file form, with its pictures and what uses its components. */
export interface CatalogState {
  file: CatalogFile;
  /** Pictures by file name (`<sha256>.<ext>`). */
  images: Map<string, Buffer>;
  componentsInUse: Set<string>;
  componentsInRows: Set<string>;
}

export async function readCatalog(db: PrismaClient, store: ImageStore): Promise<CatalogState> {
  const [componentTypes, cabinetTypes, glands, components, rows] = await Promise.all([
    db.componentType.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.cabinetType.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.cableGland.findMany({ orderBy: { size: "asc" } }),
    db.component.findMany({
      include: {
        type: { select: { name: true } },
        _count: { select: { placements: true, openings: true } },
      },
      orderBy: [{ kind: "asc" }, { manufacturer: "asc" }, { partNumber: "asc" }],
    }),
    db.placement.findMany({
      where: { count: { gt: 1 }, platen: { cabinet: { revision: { status: "WORKING" } } } },
      select: { component: { select: { manufacturer: true, partNumber: true } } },
    }),
  ]);

  const images = new Map<string, Buffer>();
  const byPath = new Map<string, string | null>();
  /** The picture's file name, read once per stored path. A missing file counts as none. */
  async function picture(path: string | null) {
    if (path === null) return null;
    if (byPath.has(path)) return byPath.get(path)!;
    const data = await store.read(path);
    const name = data ? `${sha256(data)}.${extOf(path)}` : null;
    if (data && name) images.set(name, data);
    byPath.set(path, name);
    return name;
  }

  const componentsInUse = new Set<string>();
  const entries = [];
  for (const c of components) {
    if (isBuiltIn(c)) continue; // every install has the DIN rail
    if (c._count.placements + c._count.openings > 0) componentsInUse.add(componentKey(c));
    entries.push(catalogComponentEntry(c, c.type?.name ?? null, await picture(c.imagePath)));
  }
  const cableGlands = [];
  for (const g of glands) {
    cableGlands.push({
      size: g.size,
      holeDiameter: g.holeDiameter,
      active: g.active,
      image: await picture(g.imagePath),
    });
  }

  return {
    file: {
      format: CATALOG_FILE_FORMAT,
      version: CATALOG_FILE_VERSION,
      exportedAt: new Date().toISOString(),
      componentTypes: componentTypes.map(({ name, sortOrder, active, fillColor }) => ({
        name,
        sortOrder,
        active,
        fillColor,
      })),
      cabinetTypes: cabinetTypes.map(({ name, sortOrder, active }) => ({
        name,
        sortOrder,
        active,
      })),
      cableGlands,
      components: entries,
    },
    images,
    componentsInUse,
    componentsInRows: new Set(rows.map((r) => componentKey(r.component))),
  };
}

/** The export ZIP. Pictures are already compressed, so they're stored as they are. */
export async function exportCatalog(db: PrismaClient, store: ImageStore) {
  const { file, images } = await readCatalog(db, store);
  const zip: Zippable = { [CATALOG_JSON]: strToU8(JSON.stringify(file, null, 2)) };
  for (const [name, data] of images) zip[CATALOG_IMAGES_DIR + name] = [data, { level: 0 }];
  return { zip: Buffer.from(zipSync(zip)), exportedAt: file.exportedAt };
}

const badFile = (message: string) => new HttpError(400, message);

/** An unpacked, checked import file. */
export interface CatalogUpload {
  file: CatalogFile;
  images: Map<string, Buffer>;
}

/**
 * Unpacks an import ZIP: catalog.json must be a CatalogFile; every picture must be a PNG, JPEG
 * or WebP whose name is its own SHA-256. Anything else in the ZIP is ignored.
 */
export function unpackCatalog(zip: Buffer): CatalogUpload {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zip, {
      filter: (f) => {
        const isJson = f.name === CATALOG_JSON;
        const isImage = f.name.startsWith(CATALOG_IMAGES_DIR);
        if (isJson && f.originalSize > MAX_JSON_BYTES) throw badFile("catalog.json is too large");
        if (isImage && f.originalSize > MAX_IMAGE_BYTES) {
          throw badFile(`The picture ${f.name} is too large`);
        }
        return isJson || isImage;
      },
    });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw badFile("The file isn't a ZIP made by the catalog export");
  }

  const json = entries[CATALOG_JSON];
  if (!json) throw badFile("The ZIP has no catalog.json: it isn't a catalog export");
  let raw: unknown;
  try {
    raw = JSON.parse(strFromU8(json));
  } catch {
    throw badFile("catalog.json isn't valid JSON");
  }
  const parsed = CatalogFile.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    const where = issue.path.length ? ` (${issue.path.join(".")})` : "";
    throw badFile(`catalog.json: ${issue.message}${where}`);
  }

  const images = new Map<string, Buffer>();
  for (const [path, data] of Object.entries(entries)) {
    if (path === CATALOG_JSON || path.endsWith("/")) continue;
    const name = path.slice(CATALOG_IMAGES_DIR.length);
    if (!CatalogImageName.safeParse(name).success) continue;
    const buffer = Buffer.from(data);
    // A picture that isn't what its name says is left out; rows using it show an error.
    if (sniffImage(buffer) !== extOf(name) || sha256(buffer) !== name.split(".")[0]) continue;
    images.set(name, buffer);
  }
  return { file: parsed.data, images };
}

/** Uploads waiting for their apply request, by token. One app instance, so memory is enough. */
export class PendingImports {
  private readonly uploads = new Map<string, CatalogUpload & { expires: number }>();
  constructor(private readonly now = () => Date.now()) {}

  add(upload: CatalogUpload) {
    this.prune();
    while (this.uploads.size >= MAX_PENDING_IMPORTS) {
      this.uploads.delete(this.uploads.keys().next().value!);
    }
    const token = randomUUID();
    this.uploads.set(token, { ...upload, expires: this.now() + PENDING_IMPORT_MS });
    return token;
  }

  get(token: string) {
    this.prune();
    const upload = this.uploads.get(token);
    if (!upload) {
      throw new HttpError(
        410,
        "This import has expired. Choose the file again to see a new preview.",
      );
    }
    return upload;
  }

  delete(token: string) {
    this.uploads.delete(token);
  }

  private prune() {
    const now = this.now();
    for (const [token, u] of this.uploads) if (u.expires <= now) this.uploads.delete(token);
  }
}

/** What importing `upload` would do to the catalog as it is now. */
export async function previewImport(
  db: PrismaClient,
  store: ImageStore,
  upload: CatalogUpload,
): Promise<CatalogDiff> {
  const current = await readCatalog(db, store);
  return diffCatalog(upload.file, current.file, {
    componentsInUse: current.componentsInUse,
    componentsInRows: current.componentsInRows,
    images: new Set(upload.images.keys()),
  });
}

const zeroCounts = (): Record<CatalogTable, number> =>
  Object.fromEntries(CATALOG_TABLES.map((t) => [t, 0])) as Record<CatalogTable, number>;

/** A large catalog takes longer than Prisma's 5 s default. */
const IMPORT_TRANSACTION = { timeout: 120_000, maxWait: 10_000 };

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/**
 * Applies the selected rows in one transaction, after comparing the file with the database
 * again (it may have changed since the preview). Pictures are saved afterwards, since new rows
 * need their ids for the picture keys; one that fails is reported and the row keeps its old one.
 */
export async function applyImport(
  db: PrismaClient,
  store: ImageStore,
  upload: CatalogUpload,
  selection: CatalogImportSelection,
): Promise<CatalogImportResult> {
  const { file } = upload;
  const diff = await previewImport(db, store, upload);
  const problems = checkCatalogSelection(diff, file, selection);
  if (problems.length) {
    throw new HttpError(
      409,
      `The catalog changed since the preview, or the selection can't be applied: ${problems.join("; ")}`,
    );
  }

  const added = zeroCounts();
  const updated = zeroCounts();
  const count = (table: CatalogTable, index: number) => {
    if (diff[table][index]!.status === "new") added[table]++;
    else updated[table]++;
  };
  /** Rows whose picture changes: the file's picture to save (null clears it). */
  const pictures: { folder: ImageFolder; id: number; image: string; label: string }[] = [];
  const pictureChanges = (table: CatalogTable, index: number) =>
    diff[table][index]!.status === "new" ||
    diff[table][index]!.changes.some((c) => c.field === "image");

  try {
    await db.$transaction(async (tx) => {
      for (const index of selection.componentTypes) {
        const { name, ...fields } = file.componentTypes[index]!;
        await tx.componentType.upsert({
          where: { name },
          create: { name, ...fields },
          update: fields,
        });
        count("componentTypes", index);
      }
      for (const index of selection.cabinetTypes) {
        const { name, ...fields } = file.cabinetTypes[index]!;
        await tx.cabinetType.upsert({
          where: { name },
          create: { name, ...fields },
          update: fields,
        });
        count("cabinetTypes", index);
      }
      for (const index of selection.cableGlands) {
        const { size, image, ...fields } = file.cableGlands[index]!;
        const clear =
          image === null && pictureChanges("cableGlands", index) ? { imagePath: null } : {};
        const gland = await tx.cableGland.upsert({
          where: { size },
          create: { size, ...fields },
          update: { ...fields, ...clear },
        });
        if (image !== null && pictureChanges("cableGlands", index)) {
          pictures.push({ folder: "cable-glands", id: gland.id, image, label: size });
        }
        count("cableGlands", index);
      }
      const typeIds = new Map(
        (await tx.componentType.findMany({ select: { id: true, name: true } })).map((t) => [
          t.name,
          t.id,
        ]),
      );
      for (const index of selection.components) {
        const read = readCatalogComponent(file.components[index]);
        if (!read.ok)
          throw new HttpError(409, `${diff.components[index]!.label}: ${read.errors.join("; ")}`);
        const typeId = read.type === null ? null : typeIds.get(read.type);
        if (typeId === undefined) {
          throw new HttpError(
            409,
            `${diff.components[index]!.label}: its type "${read.type}" is missing`,
          );
        }
        const data = componentColumns({ ...read.input, typeId });
        const clear =
          read.image === null && pictureChanges("components", index) ? { imagePath: null } : {};
        const where = {
          manufacturer_partNumber: { manufacturer: data.manufacturer, partNumber: data.partNumber },
        };
        const component = await tx.component.upsert({
          where,
          create: data,
          update: { ...data, ...clear },
        });
        if (read.image !== null && pictureChanges("components", index)) {
          pictures.push({
            folder: "components",
            id: component.id,
            image: read.image,
            label: diff.components[index]!.label,
          });
        }
        count("components", index);
      }
    }, IMPORT_TRANSACTION);
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new HttpError(
        409,
        "Another row already has one of these names, sizes, part numbers or codes. Nothing was imported.",
      );
    }
    throw err;
  }

  const result: CatalogImportResult = { added, updated, imagesSaved: 0, problems: [] };
  for (const p of pictures) {
    try {
      const key = newImageKey(p.folder, p.id, extOf(p.image));
      await store.save(key, upload.images.get(p.image)!);
      if (p.folder === "components") {
        await db.component.update({ where: { id: p.id }, data: { imagePath: key } });
      } else {
        await db.cableGland.update({ where: { id: p.id }, data: { imagePath: key } });
      }
      result.imagesSaved++;
    } catch {
      result.problems.push(`${p.label}: its picture couldn't be saved`);
    }
  }
  return result;
}
