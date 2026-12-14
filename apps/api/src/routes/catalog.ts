import { CatalogImportSelection } from "@cabinet-planner/shared";
import type { FastifyPluginCallback } from "fastify";
import { z } from "zod";
import { requireAuth, requirePermission } from "../auth/guards.js";
import { HttpError } from "../errors.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { ImageStore } from "../images.js";
import {
  applyImport,
  exportCatalog,
  MAX_CATALOG_ZIP_BYTES,
  PendingImports,
  previewImport,
  unpackCatalog,
} from "../services/catalogTransfer.js";

export interface CatalogRoutesOptions {
  db: PrismaClient;
  images: ImageStore;
  /** Tests pass their own, e.g. with a fake clock. */
  pending?: PendingImports;
}

/** Windows browsers label ZIPs application/x-zip-compressed. */
const ZIP_TYPES = ["application/zip", "application/x-zip-compressed"];

const TokenParams = z.object({ token: z.uuid() });

/**
 * Catalog export / import (the whole catalog as one ZIP). Export: any signed-in user, like the
 * catalog pages. Import: `components`.
 */
export const catalogRoutes: FastifyPluginCallback<CatalogRoutesOptions> = (
  app,
  { db, images, pending = new PendingImports() },
  done,
) => {
  app.addContentTypeParser(
    ZIP_TYPES,
    { parseAs: "buffer", bodyLimit: MAX_CATALOG_ZIP_BYTES },
    (_request, body, parsed) => parsed(null, body),
  );
  const write = { preHandler: requirePermission("components") };

  app.get("/catalog/export", { preHandler: requireAuth }, async (_request, reply) => {
    const { zip, exportedAt } = await exportCatalog(db, images);
    return reply
      .header("Content-Type", "application/zip")
      .header(
        "Content-Disposition",
        `attachment; filename="catalog-${exportedAt.slice(0, 10)}.zip"`,
      )
      .header("Cache-Control", "no-store")
      .send(zip);
  });

  app.post("/catalog/import/preview", write, async (request) => {
    if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
      throw new HttpError(400, "Send the catalog ZIP as the request body");
    }
    const upload = unpackCatalog(request.body);
    const diff = await previewImport(db, images, upload);
    return { ...diff, token: pending.add(upload), exportedAt: upload.file.exportedAt };
  });

  app.post("/catalog/import/:token", write, async (request) => {
    const { token } = TokenParams.parse(request.params);
    const selection = CatalogImportSelection.parse(request.body ?? {});
    const result = await applyImport(db, images, pending.get(token), selection);
    pending.delete(token);
    return result;
  });

  done();
};
