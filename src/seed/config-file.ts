/** Read a state config JSON (and its logo) from disk. */
import { readFile } from "fs/promises";
import path from "path";
import { parseStateConfig, type StateConfig } from "@/lib/state-config";

export async function readConfigFile(file = process.env.STATE_CONFIG || "config/state.example.json"): Promise<{ cfg: StateConfig; logo: { body: Buffer; contentType: string } | null; dir: string }> {
  const abs = path.resolve(file);
  const cfg = parseStateConfig(JSON.parse(await readFile(abs, "utf8")));
  let logo: { body: Buffer; contentType: string } | null = null;
  if (cfg.profile.logo) {
    const lp = path.resolve(path.dirname(abs), cfg.profile.logo);
    const ext = path.extname(lp).toLowerCase();
    try { logo = { body: await readFile(lp), contentType: ext === ".svg" ? "image/svg+xml" : ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg" }; } catch { logo = null; }
  }
  return { cfg, logo, dir: path.dirname(abs) };
}
