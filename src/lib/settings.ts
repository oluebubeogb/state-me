import { cache } from "react";
import { db, schema } from "@/db";
import { BLANK_PROFILE, DEFAULT_AI, DEFAULT_LEVELS, DEFAULT_RULES, type AiSettings, type AreaLevel, type Rules, type StateProfile } from "./profile";

export interface AppSettings {
  setupComplete: boolean;
  profile: StateProfile;
  areaLevels: AreaLevel[];
  citizenCategories: string[];
  rules: Rules;
  ai: AiSettings;
}

export function mergeSettings(rows: { key: string; value: unknown }[]): AppSettings {
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const profile = { ...BLANK_PROFILE, ...((m.get("profile") as object) ?? {}) } as StateProfile;
  profile.currency = { ...BLANK_PROFILE.currency, ...(profile.currency ?? {}) };
  profile.mapCenter = { ...BLANK_PROFILE.mapCenter, ...(profile.mapCenter ?? {}) };
  const ai = { ...DEFAULT_AI, ...((m.get("ai") as object) ?? {}) } as AiSettings;
  ai.models = { ...DEFAULT_AI.models, ...(ai.models ?? {}) };
  const levels = m.get("areaLevels") as AreaLevel[] | undefined;
  return {
    setupComplete: m.get("setupComplete") === true,
    profile,
    areaLevels: Array.isArray(levels) && levels.length ? levels : DEFAULT_LEVELS,
    citizenCategories: (m.get("citizenCategories") as string[]) ?? ["Other"],
    rules: { ...DEFAULT_RULES, ...((m.get("rules") as object) ?? {}) },
    ai,
  };
}

async function load(): Promise<AppSettings> {
  try {
    return mergeSettings(await db.select().from(schema.settings));
  } catch {
    return mergeSettings([]);
  }
}

/** Per-request cached settings (React cache); use loadSettings() outside React. */
export const getSettings = cache(load);
export const loadSettings = load;

export async function setSetting(key: keyof AppSettings, value: unknown) {
  await db.insert(schema.settings).values({ key, value: value as object }).onConflictDoUpdate({ target: schema.settings.key, set: { value: value as object, updatedAt: new Date() } });
}
