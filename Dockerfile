# syntax=docker/dockerfile:1.7
# Statewide M&E platform. Two runtime targets from one build:
#   web    – Next.js standalone server (runs migrations on start)
#   worker – BullMQ worker (runs migrations + first-run seeding on start)
# docker compose / Coolify build both: `target: web` and `target: worker`.

FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production
RUN npm run build \
  && npx esbuild src/db/migrate.ts --bundle --platform=node --format=esm --target=node22 --outfile=docker-dist/migrate.mjs \
       --banner:js="import { createRequire } from 'module'; const require = createRequire(import.meta.url);"

# ---------- web ----------
FROM node:24-bookworm-slim AS web
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils ca-certificates tini \
  && rm -rf /var/lib/apt/lists/* && mkdir -p /data/media && chown -R node:node /data
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3300 HOSTNAME=0.0.0.0 \
    MEDIA_DIR=/data/media ADMIN_CREDENTIALS_FILE=/data/local-admin.txt MIGRATIONS_DIR=/app/drizzle
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/drizzle ./drizzle
COPY --from=build --chown=node:node /app/config ./config
COPY --from=build --chown=node:node /app/docker-dist/migrate.mjs ./migrate.mjs
COPY --chown=node:node --chmod=755 docker/entrypoint.sh /entrypoint.sh
USER node
EXPOSE 3300
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3300)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--", "/bin/sh", "/entrypoint.sh"]
CMD ["web"]

# ---------- worker ----------
FROM node:24-bookworm-slim AS worker
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils ca-certificates tini \
  && rm -rf /var/lib/apt/lists/* && mkdir -p /data/media && chown -R node:node /data
WORKDIR /app
ENV NODE_ENV=production MEDIA_DIR=/data/media ADMIN_CREDENTIALS_FILE=/data/local-admin.txt MIGRATIONS_DIR=/app/drizzle
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json package-lock.json tsconfig.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node config ./config
COPY --chown=node:node drizzle ./drizzle
COPY --chown=node:node public ./public
COPY --chown=node:node --chmod=755 docker/entrypoint.sh /entrypoint.sh
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=3 \
  CMD node -e "const R=require('ioredis');const r=new R(process.env.REDIS_URL,{lazyConnect:true,maxRetriesPerRequest:1});r.connect().then(()=>r.ping()).then(()=>process.exit(0),()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--", "/bin/sh", "/entrypoint.sh"]
CMD ["worker"]
