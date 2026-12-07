import postgres from "postgres";
import { testEnv } from "./env";

/** Fresh test database, migrated and loaded with the fictional demo state, once per run. */
export default async function setup() {
  const { url } = testEnv();
  const u = new URL(url);
  const dbName = u.pathname.slice(1);
  if (!/test/.test(dbName)) throw new Error(`Refusing to reset a database whose name does not contain "test": ${dbName}`);
  const admin = postgres({ host: u.hostname, port: Number(u.port || 5432), username: decodeURIComponent(u.username), password: decodeURIComponent(u.password) || undefined, database: "postgres", max: 1, onnotice: () => {} });
  const exists = await admin`select 1 from pg_database where datname = ${dbName}`;
  if (!exists.length) await admin.unsafe(`create database "${dbName}"`);
  await admin.end();
  const c = postgres(url, { max: 1, onnotice: () => {} });
  await c.unsafe(`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`);
  await c.end();
  const { runMigrations } = await import("../src/db/migrate");
  await runMigrations(url);
  const { readConfigFile } = await import("../src/seed/config-file");
  const { applyStateConfig } = await import("../src/lib/state-config");
  const { seedDemo, finishDemo } = await import("../src/seed/demo-data");
  const { cfg, logo } = await readConfigFile();
  await applyStateConfig(cfg, { logo, markComplete: true });
  const r = await seedDemo({ password: "test-password-123" });
  await finishDemo(r.sources);
  const { seedStories } = await import("../src/seed/demo-stories");
  await seedStories();
  const { pg } = await import("../src/db");
  await pg.end();
}
