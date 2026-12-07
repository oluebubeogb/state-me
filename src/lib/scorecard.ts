import { explore, type FactOpts } from "./explore";
import type { AppSettings } from "./settings";
import type { Lookups } from "./lookups";
import type { Filters } from "./drill";

export interface ScoreRow { mdaId: string; name: string; budget: number; spent: number; budgetPerf: number | null; projects: number; projGreen: number; projRed: number; indicators: number; indOnTrack: number; reports: number; reportsOpen: number; score: number | null }

/** One row per MDA, built from the same drill engine as every other number, with the mda filter applied. */
export async function scorecards(s: AppSettings, lk: Lookups, o: FactOpts, fy?: string): Promise<ScoreRow[]> {
  const bf: Filters = fy ? { fy } : {};
  const pf: Filters = fy ? { fy } : {};
  const g = async (m: Parameters<typeof explore>[0], f: Filters) => new Map((await explore(m, f, s, lk, o, "mda")).groups.map((x) => [x.key, x.value]));
  const [bud, sp, pr, prG, prR, ind, indOk, rep] = await Promise.all([
    g("budget.revised", bf), g("budget.spent", bf), g("projects.count", pf), g("projects.count", { ...pf, rag: "green" }), g("projects.count", { ...pf, rag: "red" }),
    g("indicators.count", {}), g("indicators.count", { status: "on_track" }), g("reports.count", {}),
  ]);
  const closed = await Promise.all(["resolved", "closed", "rejected"].map((st) => g("reports.count", { status: st })));
  return lk.mdas.map((m) => {
    const budget = bud.get(m.id) ?? 0, spent = sp.get(m.id) ?? 0, projects = pr.get(m.id) ?? 0, indicators = ind.get(m.id) ?? 0, reports = rep.get(m.id) ?? 0;
    const reportsOpen = reports - closed.reduce((a, c) => a + (c.get(m.id) ?? 0), 0);
    const r: ScoreRow = { mdaId: m.id, name: m.name, budget, spent, budgetPerf: budget ? (spent / budget) * 100 : null, projects, projGreen: prG.get(m.id) ?? 0, projRed: prR.get(m.id) ?? 0, indicators, indOnTrack: indOk.get(m.id) ?? 0, reports, reportsOpen, score: null };
    const parts = [r.budgetPerf == null ? null : Math.min(1, r.budgetPerf / 100), projects ? r.projGreen / projects : null, indicators ? r.indOnTrack / indicators : null, reports ? 1 - reportsOpen / reports : null].filter((x): x is number => x != null);
    r.score = parts.length ? Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100) : null;
    return r;
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
