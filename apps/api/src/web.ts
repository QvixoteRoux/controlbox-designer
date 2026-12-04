import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { HttpError } from "./errors.js";

/**
 * Serves the built web app (apps/web/dist) from the API's own port, so a production install is
 * one process behind a reverse proxy. Vite's hashed files under /assets never change; index.html
 * is always re-checked so a new release is picked up. Any other GET outside /api gets index.html,
 * so a reloaded page or a pasted link opens the app at that page.
 */
export async function registerWeb(app: FastifyInstance, webDir: string) {
  if (!existsSync(join(webDir, "index.html"))) {
    throw new Error(`WEB_DIR has no index.html (build the web app first): ${webDir}`);
  }

  await app.register(fastifyStatic, {
    root: webDir,
    wildcard: false,
    index: false,
    setHeaders: (res, path) => {
      res.header(
        "Cache-Control",
        /[\\/]assets[\\/]/.test(path) ? "public, max-age=31536000, immutable" : "no-cache",
      );
    },
  });

  app.setNotFoundHandler((request, reply) => {
    const isPage =
      (request.method === "GET" || request.method === "HEAD") &&
      !request.url.startsWith("/api/") &&
      request.url !== "/api";
    if (!isPage) throw new HttpError(404, `Route ${request.method}:${request.url} not found`);
    return reply.header("Cache-Control", "no-cache").sendFile("index.html");
  });
}
