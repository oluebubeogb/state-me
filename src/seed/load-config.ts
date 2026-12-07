/** `npm run seed:config [file]`: apply a state config file (profile, levels, areas, sectors, MDAs, fiscal years). */
import { readConfigFile } from "./config-file";
import { applyStateConfig } from "@/lib/state-config";
import { pg } from "@/db";

const { cfg, logo } = await readConfigFile(process.argv[2]);
const r = await applyStateConfig(cfg, { logo, markComplete: process.argv.includes("--complete") });
console.log(`[config] ${cfg.profile.name}: ${r.areas} areas, ${r.sectors} sectors, ${r.mdas} MDAs`);
await pg.end();
