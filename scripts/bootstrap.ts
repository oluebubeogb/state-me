/**
 * Container start-up for the worker service (also usable by hand: `npm run bootstrap`).
 *  1. Apply migrations (advisory-locked, so the web container can run them at the same time).
 *  2. Only when the database has no users yet:
 *     - SEED_DEMO=true  → load full seed data for SEED_CONFIG (or the example config), including the config's seed
 *       content file if it names one (logins written to ADMIN_CREDENTIALS_FILE);
 *     - else SEED_CONFIG=<path> → apply a state config file;
 *  3. In both cases, ADMIN_USERNAME (+ optional ADMIN_PASSWORD) → create that super admin if it does not exist
 *     yet (a generated password goes to ADMIN_CREDENTIALS_FILE). Existing accounts are never changed.
 *  4. Queue a search reindex so the index matches the data.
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
  if (yes(process.env.SEED_DEMO)) { console.log("[bootstrap] empty database: loading seed data"); if (!process.env.DEMO_PASSWORD && process.env.ADMIN_PASSWORD) process.env.DEMO_PASSWORD = process.env.ADMIN_PASSWORD; run("src/seed/demo.ts", process.env.SEED_CONFIG ? [process.env.SEED_CONFIG] : []); }
  else {
    if (process.env.SEED_CONFIG) { console.log("[bootstrap] applying state config"); run("src/seed/load-config.ts", [process.env.SEED_CONFIG]); }
    if (!process.env.ADMIN_USERNAME) console.log("[bootstrap] no users yet: open the site and complete the setup wizard (SETUP_TOKEN), or set ADMIN_USERNAME");
  }
}
if (process.env.ADMIN_USERNAME) {
  const { ensureEnvAdmin } = await import("@/lib/admin-bootstrap");
  const r = await ensureEnvAdmin({ username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD, displayName: process.env.ADMIN_DISPLAY_NAME, credentialsFile: process.env.ADMIN_CREDENTIALS_FILE || ".local-admin.txt" });
  if (r.error) console.log(`[bootstrap] admin not created: ${r.error}`);
  else if (r.status === "created") console.log(`[bootstrap] super admin "${process.env.ADMIN_USERNAME}" created${r.generated ? " (password written to the credentials file)" : " with ADMIN_PASSWORD"}`);
  else if (r.status === "exists") console.log(`[bootstrap] super admin "${process.env.ADMIN_USERNAME}" already exists; not changed`);
}
if (n > 0 && yes(process.env.SEED_DEMO)) console.log("[bootstrap] SEED_DEMO is set but the database already has data; not seeding (see README: reseeding)");
if (process.env.REDIS_URL) {
  const { enqueue } = await import("@/lib/queue");
  // inline: "await" so a fallback in-process reindex finishes before this script closes the DB connection.
  await enqueue("search.reindex", {}, { jobId: `reindex-boot-${Date.now()}`, inline: "await" }).catch((e) => console.error("[bootstrap] search reindex failed", e));
}
await pg.end();
process.exit(0);
