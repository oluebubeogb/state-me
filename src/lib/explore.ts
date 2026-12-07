/** Fact loaders for every drillable measure. Pages, charts, exports, Q&A and tests all read figures from here. */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { applyFilters, groupBy, total, nextBy, type By, type Dim, type Fact, type Filters, type Group } from "./drill";
import { drillContext, type Lookups } from "./lookups";
import type { AppSettings } from "./settings";
import { scopeOf, type Actor } from "./rbac";
import { fiscalQuarter, indicatorStatus, projectRag } from "./budget-math";

export type MeasureKey =
  | "budget.appropriation" | "budget.revised" | "budget.released" | "budget.spent"
  | "projects.count" | "projects.contract" | "projects.paid"
  | "reports.count" | "indicators.count";

export interface MeasureDef { key: MeasureKey; label: string; money: boolean; dims: Dim[]; path: By[]; family: "budget" | "projects" | "reports" | "indicators" }

const BUDGET_DIMS: Dim[] = ["fy", "sector", "mda", "programme", "area", "econ"];
export const MEASURES: Record<MeasureKey, MeasureDef> = {
  "budget.appropriation": { key: "budget.appropriation", label: "Appropriation", money: true, family: "budget", dims: BUDGET_DIMS, path: ["sector", "mda", "programme", "record"] },
  "budget.revised": { key: "budget.revised", label: "Working budget", money: true, family: "budget", dims: BUDGET_DIMS, path: ["sector", "mda", "programme", "record"] },
  "budget.released": { key: "budget.released", label: "Released", money: true, family: "budget", dims: [...BUDGET_DIMS, "quarter"], path: ["sector", "mda", "programme", "record"] },
  "budget.spent": { key: "budget.spent", label: "Expenditure", money: true, family: "budget", dims: [...BUDGET_DIMS, "quarter"], path: ["sector", "mda", "programme", "record"] },
  "projects.count": { key: "projects.count", label: "Projects", money: false, family: "projects", dims: ["fy", "sector", "mda", "area", "status", "rag"], path: ["sector", "mda", "area", "record"] },
  "projects.contract": { key: "projects.contract", label: "Contract sum", money: true, family: "projects", dims: ["fy", "sector", "mda", "area", "status", "rag"], path: ["sector", "mda", "area", "record"] },
  "projects.paid": { key: "projects.paid", label: "Paid to contractors", money: true, family: "projects", dims: ["fy", "sector", "mda", "area", "status", "rag", "quarter"], path: ["sector", "mda", "area", "record"] },
  "reports.count": { key: "reports.count", label: "Citizen reports", money: false, family: "reports", dims: ["category", "status", "sector", "mda", "area"], path: ["category", "area", "status", "record"] },
  "indicators.count": { key: "indicators.count", label: "Indicators", money: false, family: "indicators", dims: ["goal", "mda", "status"], path: ["goal", "mda", "status", "record"] },
};
export const isMeasure = (k: string): k is MeasureKey => k in MEASURES;

export interface FactOpts { publicOnly: boolean; actor?: Actor | null; base: "internal" | "public" }

const href = (o: FactOpts, internal: string, pub: string) => (o.base === "public" ? pub : internal);

function scopeFacts(facts: Fact[], o: FactOpts) {
  if (o.publicOnly || !o.actor) return facts;
  const s = scopeOf(o.actor);
  return facts.filter((f) => (!s.mdaId || f.dims.mda === s.mdaId) && (!s.areaPath || (f.areaPath ?? "").startsWith(s.areaPath)));
}

async function budgetFacts(m: MeasureKey, s: AppSettings, o: FactOpts): Promise<Fact[]> {
  const conds = [o.publicOnly ? eq(schema.budgetLines.lifecycle, "published") : sql`${schema.budgetLines.lifecycle} <> 'trashed'`];
  if (o.publicOnly) conds.push(eq(schema.fiscalYears.published, true));
  const lines = await db.select({
    id: schema.budgetLines.id, code: schema.budgetLines.code, description: schema.budgetLines.description,
    fy: schema.budgetLines.fiscalYearId, sector: schema.budgetLines.sectorId, mda: schema.budgetLines.mdaId,
    programme: schema.budgetLines.programmeId, econ: schema.budgetLines.econClassId, areaPath: schema.areas.path,
    appropriation: schema.budgetLines.appropriation, revised: schema.budgetLines.revised,
  }).from(schema.budgetLines)
    .innerJoin(schema.fiscalYears, eq(schema.fiscalYears.id, schema.budgetLines.fiscalYearId))
    .leftJoin(schema.areas, eq(schema.areas.id, schema.budgetLines.areaId)).where(and(...conds));
  const base = (l: (typeof lines)[number], value: number, quarter?: number): Fact => ({
    recordId: l.id, recordLabel: `${l.code} · ${l.description}`, value,
    recordHref: href(o, `/budget/lines/${l.id}`, `/open-data/budget-lines/${l.id}`),
    dims: { fy: l.fy, sector: l.sector, mda: l.mda, programme: l.programme, econ: l.econ, quarter: quarter ? String(quarter) : null },
    areaPath: l.areaPath,
  });
  if (m === "budget.appropriation") return lines.map((l) => base(l, l.appropriation));
  if (m === "budget.revised") return lines.map((l) => base(l, l.revised ?? l.appropriation));
  const ids = lines.map((l) => l.id);
  if (!ids.length) return [];
  const byId = new Map(lines.map((l) => [l.id, l]));
  const t = m === "budget.released" ? schema.budgetReleases : schema.expenditures;
  const rows = await db.select({ line: t.budgetLineId, amount: t.amount, date: t.date }).from(t).where(inArray(t.budgetLineId, ids));
  return rows.map((r) => base(byId.get(r.line)!, r.amount, fiscalQuarter(r.date, s.profile.fiscalYearStartMonth)));
}

export async function projectRows(o: Pick<FactOpts, "publicOnly">) {
  return db.select({
    id: schema.projects.id, code: schema.projects.code, title: schema.projects.title, fy: schema.projects.fiscalYearId,
    sector: schema.projects.sectorId, mda: schema.projects.mdaId, areaId: schema.projects.areaId, areaPath: schema.areas.path,
    status: schema.projects.status, physicalProgress: schema.projects.physicalProgress, startDate: schema.projects.startDate,
    endDate: schema.projects.endDate, contractSum: schema.projects.contractSum, lat: schema.projects.lat, lng: schema.projects.lng,
    lifecycle: schema.projects.lifecycle, lastProgressAt: schema.projects.lastProgressAt,
  }).from(schema.projects).leftJoin(schema.areas, eq(schema.areas.id, schema.projects.areaId))
    .where(o.publicOnly ? eq(schema.projects.lifecycle, "published") : sql`${schema.projects.lifecycle} <> 'trashed'`);
}

async function projectFacts(m: MeasureKey, s: AppSettings, o: FactOpts): Promise<Fact[]> {
  const ps = await projectRows(o);
  const mk = (p: (typeof ps)[number], value: number, quarter?: number): Fact => ({
    recordId: p.id, recordLabel: `${p.code} · ${p.title}`, value,
    recordHref: href(o, `/projects/${p.id}`, `/open-data/projects/${p.id}`),
    dims: { fy: p.fy, sector: p.sector, mda: p.mda, status: p.status, rag: projectRag(p, s.rules), quarter: quarter ? String(quarter) : null },
    areaPath: p.areaPath,
  });
  if (m === "projects.count") return ps.map((p) => mk(p, 1));
  if (m === "projects.contract") return ps.map((p) => mk(p, p.contractSum));
  if (!ps.length) return [];
  const byId = new Map(ps.map((p) => [p.id, p]));
  const pays = await db.select({ project: schema.payments.projectId, amount: schema.payments.amount, date: schema.payments.date })
    .from(schema.payments).where(and(inArray(schema.payments.projectId, ps.map((p) => p.id)), eq(schema.payments.status, "paid")));
  return pays.map((x) => mk(byId.get(x.project)!, x.amount, fiscalQuarter(x.date, s.profile.fiscalYearStartMonth)));
}

async function reportFacts(o: FactOpts): Promise<Fact[]> {
  const rows = await db.select({
    id: schema.citizenReports.id, code: schema.citizenReports.trackingCode, title: schema.citizenReports.title,
    category: schema.citizenReports.category, status: schema.citizenReports.status, mda: schema.citizenReports.mdaId,
    sector: schema.citizenReports.sectorId, areaPath: schema.areas.path, moderation: schema.citizenReports.moderation,
  }).from(schema.citizenReports).leftJoin(schema.areas, eq(schema.areas.id, schema.citizenReports.areaId))
    .where(o.publicOnly ? eq(schema.citizenReports.moderation, "approved") : sql`${schema.citizenReports.moderation} <> 'spam'`);
  return rows.map((r) => ({
    recordId: r.id, recordLabel: `${r.code} · ${r.title}`, value: 1,
    recordHref: href(o, `/feedback/${r.id}`, `/open-data/reports/${r.code}`),
    dims: { category: r.category, status: r.status, mda: r.mda, sector: r.sector }, areaPath: r.areaPath,
  }));
}

/** Latest period that has both a target and a published headline value. */
export async function indicatorSummaries(o: Pick<FactOpts, "publicOnly">) {
  const inds = await db.select().from(schema.indicators).where(o.publicOnly ? eq(schema.indicators.published, true) : sql`true`);
  const targets = await db.select().from(schema.indicatorTargets);
  const actuals = await db.select().from(schema.indicatorActuals).where(eq(schema.indicatorActuals.lifecycle, "published"));
  const nodes = await db.select({ id: schema.resultNodes.id, parentId: schema.resultNodes.parentId, level: schema.resultNodes.level }).from(schema.resultNodes);
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const goalOf = (id: string | null) => { let n = id ? nodeById.get(id) : undefined; while (n && n.level !== "goal" && n.parentId) n = nodeById.get(n.parentId); return n?.level === "goal" ? n.id : null; };
  return inds.map((i) => {
    const head = actuals.filter((a) => a.indicatorId === i.id && Object.keys(a.dimension ?? {}).length === 0).sort((a, b) => b.period.localeCompare(a.period));
    const latest = head.find((a) => targets.some((t) => t.indicatorId === i.id && t.period === a.period)) ?? head[0] ?? null;
    const target = latest ? targets.find((t) => t.indicatorId === i.id && t.period === latest.period)?.value ?? null : null;
    const st = indicatorStatus(i, target, latest?.value ?? null);
    return { indicator: i, goal: goalOf(i.resultNodeId), period: latest?.period ?? null, actual: latest?.value ?? null, target, ...st };
  });
}

async function indicatorFacts(o: FactOpts): Promise<Fact[]> {
  const rows = await indicatorSummaries(o);
  return rows.map((r) => ({
    recordId: r.indicator.id, recordLabel: `${r.indicator.code} · ${r.indicator.name}`, value: 1,
    recordHref: href(o, `/results/indicators/${r.indicator.id}`, `/open-data/indicators/${r.indicator.id}`),
    dims: { goal: r.goal, mda: r.indicator.mdaId, status: r.status, indicator: r.indicator.id }, areaPath: null,
  }));
}

export async function loadFacts(m: MeasureKey, s: AppSettings, o: FactOpts): Promise<Fact[]> {
  const fam = MEASURES[m].family;
  const f = fam === "budget" ? await budgetFacts(m, s, o) : fam === "projects" ? await projectFacts(m, s, o) : fam === "reports" ? await reportFacts(o) : await indicatorFacts(o);
  return scopeFacts(f, o);
}

export interface Breakdown { measure: MeasureDef; filters: Filters; by: By; total: number; count: number; groups: Group[] }

/** Filter facts and break them down one level. Default `by` follows the measure's drill path. */
export async function explore(m: MeasureKey, filters: Filters, s: AppSettings, lk: Lookups, o: FactOpts, by?: By): Promise<Breakdown> {
  const ctx = drillContext(lk, s);
  const facts = applyFilters(await loadFacts(m, s, o), filters, ctx);
  const def = MEASURES[m];
  let areaDepthLeft = true;
  if (filters.area && lk.areaById.get(filters.area)) areaDepthLeft = lk.areaById.get(filters.area)!.level < s.areaLevels.length - 1;
  const b: By = by && (by === "record" || def.dims.includes(by)) ? by : nextBy(def.path, filters, areaDepthLeft);
  return { measure: def, filters, by: b, total: total(facts), count: facts.length, groups: groupBy(facts, b, filters, ctx) };
}

/** Quick totals for KPI cards (same engine, so a card's number equals its drill-down total). */
export async function measureTotal(m: MeasureKey, filters: Filters, s: AppSettings, lk: Lookups, o: FactOpts) {
  return total(applyFilters(await loadFacts(m, s, o), filters, drillContext(lk, s)));
}
