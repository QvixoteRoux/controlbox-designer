# Cabinet Planner: one image with the API and the built web app (served by the API on port 3000).
# Install guide: INSTALL.md. Settings come from environment variables (see .env.example).

FROM node:24-bookworm-slim AS base
# OpenSSL: Prisma's migration engine needs it (`prisma migrate deploy` runs on every start).
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global pnpm@12.18.0
WORKDIR /app

# ── Build: every package, with dev dependencies ──────────────────────────────────────────────
FROM base AS build
# `prisma generate` reads DATABASE_URL from prisma.config.ts but never connects. Placeholder for the
# build only; the real URL comes from the environment at run time.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build

# ── Runtime: production dependencies of the API, plus the built files ───────────────────────
FROM base AS runtime
ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=3000 \
    WEB_DIR=apps/web/dist
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --prod --filter api...
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/prisma apps/api/prisma
COPY --from=build /app/apps/api/prisma.config.ts apps/api/
COPY --from=build /app/apps/web/dist apps/web/dist
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/

USER node
WORKDIR /app/apps/api
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/server.js"]
