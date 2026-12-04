import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// One .env at the repo root (see guidelines/stack.md). Real environment variables win.
config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)), quiet: true });

const flag = z.enum(["true", "false"]).transform((value) => value === "true");

const Env = z
  .object({
    DATABASE_URL: z.string().min(1),
    API_HOST: z.string().default("127.0.0.1"),
    API_PORT: z.coerce.number().int().positive().default(3000),
    SESSION_COOKIE_NAME: z.string().default("cp_session"),
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    /** Folder of the built web app (apps/web/dist), served next to /api. Empty: not served. */
    WEB_DIR: z.string().optional(),

    // Images (CLAUDE.md rule 8): a local folder in dev, an S3 bucket in production.
    IMAGE_STORE: z.enum(["local", "s3"]).default("local"),
    UPLOAD_DIR: z.string().default("./uploads"),
    /** S3 API address, e.g. http://seaweedfs:8333. Empty: AWS S3 itself. */
    S3_ENDPOINT: z.string().optional(),
    S3_REGION: z.string().default("us-east-1"),
    S3_BUCKET: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    /** bucket in the path (SeaweedFS, MinIO, Garage) instead of in the host name (AWS). */
    S3_FORCE_PATH_STYLE: flag.default(true),
  })
  .superRefine((env, ctx) => {
    if (env.IMAGE_STORE === "s3") {
      for (const key of ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const) {
        if (!env[key])
          ctx.addIssue({ code: "custom", path: [key], message: "Required with IMAGE_STORE=s3" });
      }
    }
  });
export type Env = z.infer<typeof Env>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = Env.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment (check .env):\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
