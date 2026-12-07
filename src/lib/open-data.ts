/** Published-only datasets for the open-data downloads. Built from the same loaders as the dashboards. */
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadFacts, projectRows, indicatorSummaries } from "./explore";
import { loadSettings } from "./settings";
import { loadLookups } from "./lookups";
import { projectRag } from "./budget-math";

export const DATASETS = {
  "budget-lines": { label: "Budget lines with releases and spending" },
  projects: { label: "Projects with progress and payments" },
  indicators: { label: "Results indicators (latest value vs target)" },
  "indicator-values": { label: "Approved indicator values incl. disaggregation" },
  "citizen-reports": { label: "Citizen reports (no personal data)" },
} as const;
export type DatasetKey = keyof typeof DATASETS;
export const isDataset = (k: string): k is DatasetKey => k in DATASETS;

export async function dataset(key: DatasetKey): Promise<{ header: string[]; rows: (string | number | null)[][] }> {
  const s = await loadSettings();
  const lk = await loadLookups();
  const name = (id: string | null | undefined) => (id ? lk.byId.get(id)?.name ?? "" : "");
  const topArea = (path: string | null | undefined) => name(path?.split("/").filter(Boolean)[0]);
  const o = { publicOnly: true, base: "public" as const };
  if (key === "budget-lines") {
    const [ap, rv, rl, sp] = await Promise.all((["budget.appropriation", "budget.revised", "budget.released", "budget.spent"] as const).map((m) => loadFacts(m, s, o)));
    const sum = (fs: typeof ap) => { const m = new Map<string, number>(); for (const f of fs) m.set(f.recordId, (m.get(f.recordId) ?? 0) + f.value); return m; };
    const [mr, ml, ms] = [sum(rv), sum(rl), sum(sp)];
    return {
      header: ["code_description", "fiscal_year", "sector", "mda", "programme", s.areaLevels[0]?.key ?? "area", "economic_class", "appropriation", "working_budget", "released", "spent", "currency"],
      rows: ap.map((f) => [f.recordLabel, name(f.dims.fy), name(f.dims.sector), name(f.dims.mda), name(f.dims.programme), topArea(f.areaPath), name(f.dims.econ), f.value, mr.get(f.recordId) ?? 0, ml.get(f.recordId) ?? 0, ms.get(f.recordId) ?? 0, s.profile.currency.code]),
    };
  }
  if (key === "projects") {
    const ps = await projectRows({ publicOnly: true });
    const pays = ps.length ? await db.select({ p: schema.payments.projectId, a: schema.payments.amount }).from(schema.payments).where(and(inArray(schema.payments.projectId, ps.map((p) => p.id)), eq(schema.payments.status, "paid"))) : [];
    const paid = new Map<string, number>(); for (const x of pays) paid.set(x.p, (paid.get(x.p) ?? 0) + x.a);
    return {
      header: ["code", "title", "mda", "sector", s.areaLevels[0]?.key ?? "area", "status", "rag", "physical_progress_pct", "contract_sum", "paid", "start_date", "end_date", "lat", "lng"],
      rows: ps.map((p) => [p.code, p.title, name(p.mda), name(p.sector), topArea(p.areaPath), p.status, projectRag(p, s.rules), Math.round(p.physicalProgress), p.contractSum, paid.get(p.id) ?? 0, p.startDate, p.endDate, p.lat, p.lng]),
    };
  }
  if (key === "indicators") {
    const xs = await indicatorSummaries({ publicOnly: true });
    return { header: ["code", "name", "mda", "unit", "baseline", "baseline_period", "period", "target", "actual", "achievement_pct", "status"], rows: xs.map((x) => [x.indicator.code, x.indicator.name, name(x.indicator.mdaId), x.indicator.unit, x.indicator.baselineValue, x.indicator.baselinePeriod, x.period, x.target, x.actual, x.achievement == null ? null : Math.round(x.achievement), x.status]) };
  }
  if (key === "indicator-values") {
    const rows = await db.select({ a: schema.indicatorActuals, i: schema.indicators }).from(schema.indicatorActuals).innerJoin(schema.indicators, eq(schema.indicators.id, schema.indicatorActuals.indicatorId)).where(and(eq(schema.indicatorActuals.lifecycle, "published"), eq(schema.indicators.published, true)));
    return { header: ["indicator_code", "indicator", "period", "disaggregation", "value", "unit", "area"], rows: rows.map(({ a, i }) => [i.code, i.name, a.period, Object.entries(a.dimension).map(([k, v]) => `${k}=${v}`).join(";") || "total", a.value, i.unit, name(a.areaId)]) };
  }
  const facts = await loadFacts("reports.count", s, o);
  const meta = facts.length ? await db.select({ id: schema.citizenReports.id, createdAt: schema.citizenReports.createdAt }).from(schema.citizenReports).where(inArray(schema.citizenReports.id, facts.map((f) => f.recordId))) : [];
  const at = new Map(meta.map((m) => [m.id, m.createdAt.toISOString().slice(0, 10)]));
  return { header: ["code_title", "category", "status", "mda", "sector", s.areaLevels[0]?.key ?? "area", "received"], rows: facts.map((f) => [f.recordLabel, f.dims.category ?? "", f.dims.status ?? "", name(f.dims.mda), name(f.dims.sector), topArea(f.areaPath), at.get(f.recordId) ?? ""]) };
}
