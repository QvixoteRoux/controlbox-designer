import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildTestApp } from "../test/helpers.js";

// A stand-in for apps/web/dist.
const webDir = mkdtempSync(join(tmpdir(), "cp-web-"));
mkdirSync(join(webDir, "assets"));
writeFileSync(join(webDir, "index.html"), "<!doctype html><title>Cabinet Planner</title>");
writeFileSync(join(webDir, "assets", "index-abc123.js"), "console.log(1)");
afterAll(() => rmSync(webDir, { recursive: true, force: true }));

describe("serving the web app (WEB_DIR)", () => {
  it("serves index.html at / without caching it", async () => {
    const app = await buildTestApp({ webDir });

    const res = await app.inject({ method: "GET", url: "/" });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.headers["cache-control"]).toBe("no-cache");
    expect(res.body).toContain("Cabinet Planner");
    await app.close();
  });

  it("caches hashed assets for good", async () => {
    const app = await buildTestApp({ webDir });

    const res = await app.inject({ method: "GET", url: "/assets/index-abc123.js" });

    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toContain("immutable");
    await app.close();
  });

  it("answers an app page (a reload or a pasted link) with index.html", async () => {
    const app = await buildTestApp({ webDir });

    const res = await app.inject({ method: "GET", url: "/projects/4/machines/2" });

    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("Cabinet Planner");
    await app.close();
  });

  it("keeps unknown /api routes and writes as JSON 404s", async () => {
    const app = await buildTestApp({ webDir });

    const api = await app.inject({ method: "GET", url: "/api/nope" });
    const post = await app.inject({ method: "POST", url: "/somewhere" });

    expect(api.statusCode).toBe(404);
    expect(api.json()).toMatchObject({ statusCode: 404, error: "Not Found" });
    expect(post.statusCode).toBe(404);
    await app.close();
  });

  it("still answers the API", async () => {
    const app = await buildTestApp({ webDir });

    const res = await app.inject({ method: "GET", url: "/api/health" });

    expect(res.statusCode).toBe(200);
    await app.close();
  });

  it("refuses to start when WEB_DIR has no index.html", async () => {
    const empty = mkdtempSync(join(tmpdir(), "cp-web-empty-"));
    await expect(buildTestApp({ webDir: empty })).rejects.toThrow("no index.html");
    rmSync(empty, { recursive: true, force: true });
  });
});
