# syntax=docker/dockerfile:1
# Build from the repository root: docker build -f apps/api/Dockerfile .

FROM node:24-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /app

# Prune the monorepo to the api workspace and its internal dependencies
FROM base AS prepare
COPY . .
RUN pnpm dlx turbo@2.10.13 prune api --docker

# Install dependencies first so this layer caches until lockfile/manifests change
FROM base AS builder
# Build toolchain for native dev dependencies (better-sqlite3 falls back to source build). Not copied to runner.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
COPY --from=prepare /app/out/json/ .
COPY --from=prepare /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
COPY --from=prepare /app/out/pnpm-workspace.yaml ./pnpm-workspace.yaml
RUN pnpm install --frozen-lockfile

COPY --from=prepare /app/out/full/ .
# Root shared TypeScript config extended by workspace packages; turbo prune does not copy it
COPY --from=prepare /app/tsconfig.base.json ./
# Build-only placeholders so env validation passes during codegen/build (start/env.ts).
# Scoped to this RUN; the runner stage does not inherit them. Real values come from Railway at runtime.
RUN NODE_ENV=production PORT=3333 HOST=0.0.0.0 LOG_LEVEL=info \
    APP_URL=http://localhost:3333 SESSION_DRIVER=cookie DB_CONNECTION=sqlite \
    DISPATCH_WORKER_URL=http://localhost:8787 \
    APP_KEY=build-only-placeholder DISPATCH_SERVICE_TOKEN=build-only-placeholder \
    pnpm turbo run build --filter=api
# Self-contained production node_modules (shared package injected)
# Remove the native sqlite driver; knex only loads it when DB_CONNECTION=sqlite (never in production)
RUN pnpm --filter api --prod deploy --legacy /out/api \
 && rm -rf /out/api/node_modules/.pnpm/better-sqlite3@*

FROM node:24-slim AS runner
ENV NODE_ENV=production
ENV HOST=0.0.0.0
WORKDIR /app
RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs adonis
COPY --from=builder --chown=adonis:nodejs /out/api/node_modules ./node_modules
COPY --from=builder --chown=adonis:nodejs /app/apps/api/build ./build
USER adonis
WORKDIR /app/build
EXPOSE 3333
CMD ["node", "bin/server.js"]
