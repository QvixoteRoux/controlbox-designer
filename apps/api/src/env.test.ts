import { describe, expect, it } from "vitest";
import { loadEnv } from "./env.js";

const DATABASE_URL = "postgresql://planner:planner@localhost:5432/cabinet_planner";

describe("loadEnv", () => {
  it("defaults to the local image store and serves no web app", () => {
    const env = loadEnv({ DATABASE_URL });
    expect(env.IMAGE_STORE).toBe("local");
    expect(env.WEB_DIR).toBeUndefined();
  });

  it("needs a bucket and keys with IMAGE_STORE=s3", () => {
    expect(() => loadEnv({ DATABASE_URL, IMAGE_STORE: "s3" })).toThrow(/S3_BUCKET/);
    const env = loadEnv({
      DATABASE_URL,
      IMAGE_STORE: "s3",
      S3_ENDPOINT: "http://seaweedfs:8333",
      S3_BUCKET: "cabinet-planner",
      S3_ACCESS_KEY_ID: "id",
      S3_SECRET_ACCESS_KEY: "secret",
      S3_FORCE_PATH_STYLE: "false",
    });
    expect(env.S3_FORCE_PATH_STYLE).toBe(false);
    expect(env.S3_REGION).toBe("us-east-1");
  });
});
