#!/bin/sh
# web:    apply migrations (advisory-locked), then start the Next.js standalone server.
# worker: apply migrations, first-run seeding (SEED_DEMO=true / SEED_CONFIG / ADMIN_USERNAME, only on an
#         empty database), then start the BullMQ worker.
set -e
case "$1" in
  web)
    node /app/migrate.mjs
    exec node /app/server.js ;;
  worker)
    node --import tsx scripts/bootstrap.ts
    exec node --import tsx src/worker/index.ts ;;
  *) exec "$@" ;;
esac
