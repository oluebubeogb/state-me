/**
 * State configuration: the only place a deployment's identity comes from. A JSON file (see
 * config/state.example.json) or the setup wizard fills these tables; CSV importers add geography and MDAs.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { setSetting } from "./settings";
import { BLANK_PROFILE, DEFAULT_AI, DEFAULT_RULES } from "./profile";
import { csvObjects } from "./csv";
import { putObject } from "./storage";

const AreaNode: z.ZodType<AreaInput> = z.lazy(() => z.object({
  code: z.string().min(1), name: z.string().min(1), lat: z.number().optional(), lng: z.number().optional(),
  children: z.array(AreaNode).optional(),
}));
export interface AreaInput { code: string; name: string; lat?: number; lng?: number; children?: AreaInput[] }

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const StateConfigSchema = z.object({
  profile: z.object({
    name: z.string().min(1), shortName: z.string().optional(), officialName: z.string().optional(), country: z.string().optional(),
    tagline: z.string().optional(), executiveTitle: z.string().optional(), meUnitName: z.string().optional(), meUnitShort: z.string().optional(), meUnitCompact: z.string().optional(),
    contactEmail: z.string().optional(), contactPhone: z.string().optional(),
    primaryColor: hex.optional(), accentColor: hex.optional(), logo: z.string().optional(),
    currency: z.object({ code: z.string(), symbol: z.string(), locale: z.string().default("en"), name: z.string().optional() }),
    timezone: z.string().optional(),
    mapCenter: z.object({ lat: z.number(), lng: z.number(), zoom: z.number() }).optional(),
    fiscalYearStartMonth: z.number().int().min(1).max(12).default(1),
    fiscalYears: z.array(z.object({ label: z.string(), start: z.string(), end: z.string(), current: z.boolean().optional(), published: z.boolean().optional() })).default([]),
    planTitle: z.string().optional(),
  }),
  areaLevels: z.array(z.object({ key: z.string(), label: z.string(), plural: z.string() })).min(1),
  areas: z.array(AreaNode).default([]),
  sectors: z.array(z.object({ code: z.string(), name: z.string() })).default([]),
  mdas: z.array(z.object({ code: z.string(), name: z.string(), shortName: z.string().optional(), kind: z.string().optional(), sector: z.string().optional() })).default([]),
  economicClassifications: z.array(z.object({ code: z.string(), name: z.string(), kind: z.string().optional() })).default([]),
  citizenCategories: z.array(z.string()).default(["Other"]),
  settings: z.record(z.string(), z.number()).optional(),
  /** Optional seed content file (projects, stories, reports, imagery), relative to the config file. Used only by the seed. */
  seed: z.string().optional(),
  ai: z.object({ enabled: z.boolean().optional(), monthlyBudgetUsd: z.number().optional(), costPerSecondUsd: z.number().optional(), models: z.object({ text: z.string().optional(), fast: z.string().optional(), vision: z.string().optional() }).optional() }).optional(),
});
export type StateConfig = z.infer<typeof StateConfigSchema>;

export function parseStateConfig(json: unknown): StateConfig {
  return StateConfigSchema.parse(json);
}

export interface ApplyOptions { logo?: { body: Buffer; contentType: string } | null; markComplete?: boolean }

export async function applyProfile(cfg: StateConfig, opts: ApplyOptions = {}) {
  const p = cfg.profile;
  let logoKey = "";
  if (opts.logo) {
    const ext = opts.logo.contentType.includes("svg") ? "svg" : opts.logo.contentType.includes("png") ? "png" : opts.logo.contentType.includes("webp") ? "webp" : "jpg";
    logoKey = `brand/logo-${Date.now()}.${ext}`;
    await putObject(logoKey, opts.logo.body, opts.logo.contentType);
  }
  await setSetting("profile", {
    ...BLANK_PROFILE,
    name: p.name, shortName: p.shortName ?? p.name, officialName: p.officialName ?? p.name, country: p.country ?? "",
    tagline: p.tagline ?? "", executiveTitle: p.executiveTitle ?? BLANK_PROFILE.executiveTitle, meUnitName: p.meUnitName ?? BLANK_PROFILE.meUnitName, meUnitShort: p.meUnitShort ?? "", meUnitCompact: p.meUnitCompact ?? "",
    contactEmail: p.contactEmail ?? "", contactPhone: p.contactPhone ?? "",
    primaryColor: p.primaryColor ?? BLANK_PROFILE.primaryColor, accentColor: p.accentColor ?? BLANK_PROFILE.accentColor,
    logoKey, currency: p.currency, timezone: p.timezone ?? "UTC", mapCenter: p.mapCenter ?? BLANK_PROFILE.mapCenter,
    fiscalYearStartMonth: p.fiscalYearStartMonth, planTitle: p.planTitle ?? BLANK_PROFILE.planTitle,
  });
  await setSetting("areaLevels", cfg.areaLevels);
  await setSetting("citizenCategories", cfg.citizenCategories);
  await setSetting("rules", { ...DEFAULT_RULES, ...(cfg.settings ?? {}) });
  await setSetting("ai", { ...DEFAULT_AI, ...(cfg.ai ?? {}), models: { ...DEFAULT_AI.models, ...(cfg.ai?.models ?? {}) } });
  for (const fy of p.fiscalYears) await upsertFiscalYear(fy);
}

export async function upsertFiscalYear(fy: { label: string; start: string; end: string; current?: boolean; published?: boolean }) {
  if (fy.current) await db.update(schema.fiscalYears).set({ isCurrent: false });
  await db.insert(schema.fiscalYears).values({ label: fy.label, startDate: fy.start, endDate: fy.end, isCurrent: !!fy.current, published: !!fy.published })
    .onConflictDoUpdate({ target: schema.fiscalYears.label, set: { startDate: fy.start, endDate: fy.end, isCurrent: !!fy.current, published: !!fy.published } });
}

/** Insert or update one area under a parent (by code). Returns its id and path. */
export async function upsertArea(a: { code: string; name: string; lat?: number | null; lng?: number | null }, level: number, parent: { id: string; path: string } | null) {
  const [existing] = await db.select().from(schema.areas).where(eq(schema.areas.code, a.code));
  if (existing) {
    const path = `${parent?.path ?? "/"}${existing.id}/`;
    await db.update(schema.areas).set({ name: a.name, level, parentId: parent?.id ?? null, path, lat: a.lat ?? existing.lat, lng: a.lng ?? existing.lng }).where(eq(schema.areas.id, existing.id));
    return { id: existing.id, path };
  }
  const id = crypto.randomUUID();
  const path = `${parent?.path ?? "/"}${id}/`;
  await db.insert(schema.areas).values({ id, code: a.code, name: a.name, level, parentId: parent?.id ?? null, path, lat: a.lat ?? null, lng: a.lng ?? null });
  return { id, path };
}

export async function applyAreas(nodes: AreaInput[], level = 0, parent: { id: string; path: string } | null = null): Promise<number> {
  let n = 0;
  for (const a of nodes) {
    const r = await upsertArea(a, level, parent);
    n += 1 + (a.children?.length ? await applyAreas(a.children, level + 1, r) : 0);
  }
  return n;
}

export async function applySectorsAndMdas(cfg: Pick<StateConfig, "sectors" | "mdas" | "economicClassifications">) {
  let i = 0;
  for (const s of cfg.sectors) {
    await db.insert(schema.sectors).values({ code: s.code, name: s.name, sortOrder: i++ }).onConflictDoUpdate({ target: schema.sectors.code, set: { name: s.name } });
  }
  const sectors = await db.select().from(schema.sectors);
  for (const m of cfg.mdas) {
    const sectorId = sectors.find((s) => s.code === m.sector)?.id ?? null;
    await db.insert(schema.mdas).values({ code: m.code, name: m.name, shortName: m.shortName ?? null, kind: m.kind ?? "ministry", sectorId })
      .onConflictDoUpdate({ target: schema.mdas.code, set: { name: m.name, shortName: m.shortName ?? null, kind: m.kind ?? "ministry", sectorId } });
  }
  for (const e of cfg.economicClassifications) {
    await db.insert(schema.econClasses).values({ code: e.code, name: e.name, kind: e.kind ?? "recurrent" }).onConflictDoUpdate({ target: schema.econClasses.code, set: { name: e.name } });
  }
}

export async function applyStateConfig(cfg: StateConfig, opts: ApplyOptions = {}) {
  await applyProfile(cfg, opts);
  const areas = await applyAreas(cfg.areas);
  await applySectorsAndMdas(cfg);
  if (opts.markComplete) await setSetting("setupComplete", true);
  return { areas, sectors: cfg.sectors.length, mdas: cfg.mdas.length };
}

export type CsvKind = "areas" | "mdas" | "sectors";
export interface CsvImportResult { inserted: number; errors: string[] }

/**
 * CSV import. areas: code,name,parent_code,lat,lng (level = parent's level + 1, or `level` for top rows).
 * mdas: code,name,short_name,kind,sector_code. sectors: code,name.
 */
export async function importCsv(kind: CsvKind, text: string, opts: { level?: number } = {}): Promise<CsvImportResult> {
  const rows = csvObjects(text);
  const errors: string[] = [];
  let inserted = 0;
  if (kind === "sectors") {
    await applySectorsAndMdas({ sectors: rows.filter((r) => r.code && r.name).map((r) => ({ code: r.code, name: r.name })), mdas: [], economicClassifications: [] });
    return { inserted: rows.length, errors };
  }
  if (kind === "mdas") {
    const valid = rows.filter((r, i) => (r.code && r.name) || (errors.push(`Row ${i + 2}: code and name are required`), false));
    await applySectorsAndMdas({ sectors: [], mdas: valid.map((r) => ({ code: r.code, name: r.name, shortName: r.short_name || undefined, kind: r.kind || undefined, sector: r.sector_code || undefined })), economicClassifications: [] });
    return { inserted: valid.length, errors };
  }
  const all = await db.select().from(schema.areas);
  const byCode = new Map(all.map((a) => [a.code, a]));
  for (const [i, r] of rows.entries()) {
    if (!r.code || !r.name) { errors.push(`Row ${i + 2}: code and name are required`); continue; }
    const parent = r.parent_code ? byCode.get(r.parent_code) : null;
    if (r.parent_code && !parent) { errors.push(`Row ${i + 2}: parent ${r.parent_code} not found`); continue; }
    const level = parent ? parent.level + 1 : (opts.level ?? 0);
    const lat = r.lat ? Number(r.lat) : null, lng = r.lng ? Number(r.lng) : null;
    const res = await upsertArea({ code: r.code, name: r.name, lat, lng }, level, parent ? { id: parent.id, path: parent.path } : null);
    byCode.set(r.code, { ...(byCode.get(r.code) ?? ({} as typeof all[number])), id: res.id, path: res.path, level, code: r.code, name: r.name });
    inserted++;
  }
  return { inserted, errors };
}
