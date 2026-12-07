/**
 * Container start-up for the worker service (also usable by hand: `npm run bootstrap`).
 *  1. Apply migrations (advisory-locked, so the web container can run them at the same time).
 *  2. Only when the database has no users yet:
 *     - SEED_DEMO=true  → load the fictional demo state (logins written to ADMIN_CREDENTIALS_FILE);
 *     - else SEED_CONFIG=<path> → apply a state config file;
 *     - and ADMIN_USERNAME (+ optional ADMIN_PASSWORD) → create the first super admin.
 *  3. Queue a search reindex so the index matches the data.
 * Never wipes an existing database and never prints passwords.
 */
import { execFileSync } from "child_process";
import { runMigrations } from "@/db/migrate";

const yes = (v?: string) => /^(1|true|yes)$/i.test(v ?? "");
const run = (script: string, args: string[] = []) => execFileSync(process.execPath, ["--import", "tsx", script, ...args], { stdio: "inherit", env: process.env });

await runMigrations();
console.log("[bootstrap] migrations applied");
const { db, pg, schema } = await import("@/db");
const { count } = await import("drizzle-orm");
const [{ n }] = await db.select({ n: count() }).from(schema.users);
if (n === 0) {
  if (yes(process.env.SEED_DEMO)) { console.log("[bootstrap] empty database: loading the demo state"); if (!process.env.DEMO_PASSWORD && process.env.ADMIN_PASSWORD) process.env.DEMO_PASSWORD = process.env.ADMIN_PASSWORD; run("src/seed/demo.ts"); }
  else {
    if (process.env.SEED_CONFIG) { console.log("[bootstrap] applying state config"); run("src/seed/load-config.ts", [process.env.SEED_CONFIG]); }
    if (process.env.ADMIN_USERNAME) { console.log("[bootstrap] creating the first super admin"); run("scripts/create-admin.ts", [process.env.ADMIN_USERNAME, process.env.ADMIN_DISPLAY_NAME ?? "System Administrator"]); }
    else console.log("[bootstrap] no users yet: open the site and complete the setup wizard (SETUP_TOKEN), or set ADMIN_USERNAME");
  }
} else if (yes(process.env.SEED_DEMO)) console.log("[bootstrap] SEED_DEMO is set but the database already has data; not seeding");
if (process.env.REDIS_URL) {
  const { enqueue } = await import("@/lib/queue");
  await enqueue("search.reindex", {}, { jobId: `reindex-boot-${Date.now()}` }).catch(() => {});
}
await pg.end();
process.exit(0);
