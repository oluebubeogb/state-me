import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import path from "path";

/**
 * Apply pending migrations. Safe to run on every container start and from several containers at once:
 * a Postgres advisory lock serialises runs, and drizzle skips migrations that are already applied.
 */
export async function runMigrations(url = process.env.DATABASE_URL ?? "postgres://app@localhost:5432/state_me") {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await client`select pg_advisory_lock(727274)`;
    await migrate(drizzle(client), { migrationsFolder: process.env.MIGRATIONS_DIR ?? path.join(process.cwd(), "drizzle") });
  } finally {
    await client`select pg_advisory_unlock(727274)`.catch(() => {});
    await client.end();
  }
}

if (/migrate\.(ts|mjs|js)$/.test(process.argv[1] ?? "")) {
  await runMigrations();
  console.log("[migrate] done");
}
