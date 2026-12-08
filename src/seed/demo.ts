/**
 * `npm run seed:demo [config.json]`: reset the database and load a full set of seed data for a state config
 * (default STATE_CONFIG or the example config). If the config names a seed content file ("seed"), its budget
 * totals, projects, stories, news, M&E reports, office and imagery are used. Writes local logins to
 * ADMIN_CREDENTIALS_FILE or .local-admin.txt (git-ignored); never prints the password.
 */
import { writeFile } from "fs/promises";
import { readConfigFile } from "./config-file";
import { readSeedContent } from "./content-file";
import { setImageDir } from "./demo-images";
import { applyStateConfig } from "@/lib/state-config";
import { seedDemo, wipeData, finishDemo } from "./demo-data";
import { seedStories } from "./demo-stories";
import { contentOffice } from "./content-seed";
import { audit } from "@/lib/audit";
import { db, schema, pg } from "@/db";

process.env.INLINE_JOBS = "1";
const { cfg, logo, dir } = await readConfigFile(process.argv[2]);
const content = await readSeedContent(dir, cfg.seed);
if (content) setImageDir(content.imageDir);
await wipeData();
await applyStateConfig(cfg, { logo, markComplete: true });
const r = await seedDemo({ password: process.env.DEMO_PASSWORD, content });
if (content) {
  const [dirU] = await db.select().from(schema.users);
  const mdas = await db.select().from(schema.mdas);
  await contentOffice(content, { authorId: dirU?.id ?? null, mdaByCode: new Map(mdas.map((m) => [m.code, m])) });
}
await finishDemo(r.sources);
const st = await seedStories(content);
await audit({ action: "seed.load", meta: { state: cfg.profile.name, content: !!content } });
const file = process.env.ADMIN_CREDENTIALS_FILE || ".local-admin.txt";
await writeFile(file, `Local logins (${cfg.profile.name}). Same password for every seeded user.\nusers: admin (super admin), me.director, me.analyst, mda.works, mda.health, field.officer, lga.officer, viewer\npassword: ${r.password}\n`, { mode: 0o600 });
console.log(`[seed] ${cfg.profile.name}: ${r.projects} projects, ${r.visits} site visits, ${r.indicators} indicators, ${r.reports} citizen reports, ${st.stories} stories, ${st.docs ?? 0} search docs. Logins written to ${file}`);
await pg.end();
process.exit(0); // close any lingering Redis/queue handles
