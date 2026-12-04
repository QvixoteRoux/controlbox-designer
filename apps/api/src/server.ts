import { S3Client } from "@aws-sdk/client-s3";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp } from "./app.js";
import { createPrisma } from "./db.js";
import { loadEnv, type Env } from "./env.js";
import { LocalImageStore, S3ImageStore, type ImageStore } from "./images.js";

const env = loadEnv();
const prisma = createPrisma(env.DATABASE_URL);
// Relative UPLOAD_DIR and WEB_DIR are relative to the repo root, like .env (src/ and dist/ are
// 3 levels down).
const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

async function createImageStore(env: Env): Promise<ImageStore> {
  if (env.IMAGE_STORE === "local") return new LocalImageStore(resolve(repoRoot, env.UPLOAD_DIR));
  const client = new S3Client({
    endpoint: env.S3_ENDPOINT || undefined,
    region: env.S3_REGION,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials: {
      // Checked by loadEnv when IMAGE_STORE=s3.
      accessKeyId: env.S3_ACCESS_KEY_ID!,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
    },
  });
  const store = new S3ImageStore(client, env.S3_BUCKET!);
  // The S3 server may still be starting (compose starts them together): retry for a minute.
  for (let attempt = 1; ; attempt++) {
    try {
      await store.ensureBucket();
      return store;
    } catch (err) {
      if (attempt === 30) throw err;
      console.warn(`S3 not reachable yet (${(err as Error).message}), retrying…`);
      await new Promise((done) => setTimeout(done, 2000));
    }
  }
}

const app = await buildApp(
  {
    db: prisma,
    pingDb: async () => {
      await prisma.$queryRaw`SELECT 1`;
    },
    auth: {
      cookieName: env.SESSION_COOKIE_NAME,
      secureCookies: env.NODE_ENV === "production",
    },
    images: await createImageStore(env),
    webDir: env.WEB_DIR ? resolve(repoRoot, env.WEB_DIR) : undefined,
  },
  { logger: { level: env.NODE_ENV === "production" ? "info" : "debug" } },
);

if (env.NODE_ENV === "production" && env.IMAGE_STORE === "local") {
  app.log.warn("IMAGE_STORE=local in production: images are kept in a folder, not in S3");
}

app.addHook("onClose", async () => {
  await prisma.$disconnect();
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}

try {
  await app.listen({ host: env.API_HOST, port: env.API_PORT });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
