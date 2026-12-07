/**
 * `npm run seed:demo`: reset and load an obviously fictional demo state from the example config
 * (or STATE_CONFIG). Writes demo logins to .local-admin.txt (git-ignored); never prints the password.
 */
import { writeFile } from "fs/promises";
import { readConfigFile } from "./config-file";
import { applyStateConfig } from "@/lib/state-config";
import { seedDemo, wipeData, finishDemo } from "./demo-data";
import { seedStories } from "./demo-stories";
import { audit } from "@/lib/audit";
import { pg } from "@/db";

process.env.INLINE_JOBS = "1";
const { cfg, logo } = await readConfigFile(process.argv[2]);
await wipeData();
await applyStateConfig(cfg, { logo, markComplete: true });
const r = await seedDemo({ password: process.env.DEMO_PASSWORD });
await finishDemo(r.sources);
const st = await seedStories();
await audit({ action: "demo.seed", meta: { state: cfg.profile.name } });
const file = process.env.ADMIN_CREDENTIALS_FILE || ".local-admin.txt";
await writeFile(file, `Local logins for the demo (${cfg.profile.name}). Same password for every demo user.\nusers: admin (super admin), me.director, me.analyst, mda.works, mda.health, field.officer, lga.officer, viewer\npassword: ${r.password}\n`, { mode: 0o600 });
console.log(`[demo] ${cfg.profile.name}: ${r.projects} projects, ${r.visits} site visits, ${r.indicators} indicators, ${r.reports} citizen reports, ${st.stories} stories, ${st.docs ?? 0} search docs. Logins written to ${file}`);
await pg.end();
process.exit(0); // close any lingering Redis/queue handles
