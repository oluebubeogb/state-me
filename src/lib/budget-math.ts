/** Budget performance arithmetic (pure, unit-tested). */
export interface LineFigures { appropriation: number; revised?: number | null; released: number; spent: number }

export interface Performance {
  appropriation: number;
  /** Working budget: revised when a revision exists, otherwise the appropriation. */
  budget: number;
  released: number;
  spent: number;
  /** released / budget */
  releaseRate: number | null;
  /** spent / budget: the headline "budget performance" */
  performance: number | null;
  /** spent / released: how much of the cash released was used */
  utilisation: number | null;
  /** budget - spent (positive = under-spend) */
  variance: number;
  /** (spent - budget) / budget */
  variancePct: number | null;
}

const ratio = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);
const r2 = (n: number) => Math.round(n * 100) / 100;

export function workingBudget(l: Pick<LineFigures, "appropriation" | "revised">) {
  return l.revised != null ? Number(l.revised) : Number(l.appropriation);
}

export function performance(l: LineFigures): Performance {
  const appropriation = Number(l.appropriation) || 0;
  const budget = workingBudget(l);
  const released = Number(l.released) || 0;
  const spent = Number(l.spent) || 0;
  return {
    appropriation, budget, released, spent,
    releaseRate: ratio(released, budget),
    performance: ratio(spent, budget),
    utilisation: ratio(spent, released),
    variance: r2(budget - spent),
    variancePct: budget > 0 ? ((spent - budget) / budget) * 100 : null,
  };
}

/** Sum line figures then compute performance on the totals (never average the percentages). */
export function totalPerformance(lines: LineFigures[]): Performance {
  const t = lines.reduce((s, l) => ({
    appropriation: s.appropriation + (Number(l.appropriation) || 0),
    revised: (s.revised ?? 0) + workingBudget(l),
    released: s.released + (Number(l.released) || 0),
    spent: s.spent + (Number(l.spent) || 0),
  }), { appropriation: 0, revised: 0 as number, released: 0, spent: 0 });
  return performance({ appropriation: r2(t.appropriation), revised: r2(t.revised ?? 0), released: r2(t.released), spent: r2(t.spent) });
}

/** Fiscal quarter (1-4) of a date for a fiscal year starting in `startMonth` (1 = January). */
export function fiscalQuarter(date: string | Date, startMonth = 1) {
  const d = typeof date === "string" ? new Date(date.length === 10 ? date + "T12:00:00Z" : date) : date;
  const m = d.getUTCMonth() + 1;
  const offset = (m - startMonth + 12) % 12;
  return Math.floor(offset / 3) + 1;
}

/** Cumulative quarterly series from dated amounts. */
export function quarterlySeries(items: { quarter: number; amount: number }[]) {
  const q = [0, 0, 0, 0];
  for (const i of items) if (i.quarter >= 1 && i.quarter <= 4) q[i.quarter - 1] += Number(i.amount) || 0;
  const cumulative = q.reduce<number[]>((acc, v, i) => [...acc, (acc[i - 1] ?? 0) + v], []);
  return { quarterly: q.map(r2), cumulative: cumulative.map(r2) };
}

/** Expected share of the year elapsed at the end of a quarter (for "on pace" comparisons). */
export const expectedByQuarter = (q: number) => Math.min(100, Math.max(0, q * 25));

/* ---------- project progress & RAG ---------- */

export type Rag = "green" | "amber" | "red" | "grey";

export function expectedProgress(start: string | null, end: string | null, today = new Date()) {
  if (!start || !end) return null;
  const s = new Date(start + "T00:00:00Z").getTime(), e = new Date(end + "T00:00:00Z").getTime();
  if (e <= s) return null;
  return Math.max(0, Math.min(100, ((today.getTime() - s) / (e - s)) * 100));
}

export function projectRag(p: { status: string; physicalProgress: number; startDate: string | null; endDate: string | null }, rules: { ragGreenGap: number; ragAmberGap: number }, today = new Date()): Rag {
  if (p.status === "completed") return "green";
  if (p.status === "abandoned" || p.status === "suspended") return "red";
  const exp = expectedProgress(p.startDate, p.endDate, today);
  if (exp == null) return "grey";
  if (p.status === "planned" && exp === 0) return "grey";
  const gap = exp - (p.physicalProgress ?? 0);
  if (gap <= rules.ragGreenGap) return "green";
  if (gap <= rules.ragAmberGap) return "amber";
  return "red";
}

export const financialProgress = (paid: number, contractSum: number) => (contractSum > 0 ? Math.min(100, (paid / contractSum) * 100) : 0);

/** Weighted physical progress from milestones (each milestone 0-100). */
export function milestoneProgress(ms: { weight: number; progress: number }[]) {
  const w = ms.reduce((s, m) => s + (m.weight || 0), 0);
  if (!w) return 0;
  return ms.reduce((s, m) => s + (m.weight || 0) * Math.min(100, Math.max(0, m.progress)), 0) / w;
}

/* ---------- indicators ---------- */

export type IndicatorStatus = "on_track" | "at_risk" | "off_track" | "no_data";
export function indicatorStatus(i: { direction: string; baselineValue: number | null }, target: number | null, actual: number | null): { status: IndicatorStatus; achievement: number | null } {
  if (actual == null || target == null) return { status: "no_data", achievement: null };
  const base = i.baselineValue ?? 0;
  let ach: number;
  if (i.direction === "decrease") ach = base === target ? (actual <= target ? 100 : 0) : ((base - actual) / (base - target)) * 100;
  else ach = target === base ? (actual >= target ? 100 : 0) : ((actual - base) / (target - base)) * 100;
  if (!Number.isFinite(ach)) ach = 0;
  const status: IndicatorStatus = ach >= 90 ? "on_track" : ach >= 60 ? "at_risk" : "off_track";
  return { status, achievement: Math.round(ach * 10) / 10 };
}
