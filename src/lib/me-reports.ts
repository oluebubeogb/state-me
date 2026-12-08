/**
 * Periodic M&E reports (annual, quarterly, monthly): period labels, search keywords and the period filter.
 * Pure helpers at the top (unit-tested); DB helpers below. Nothing here is state-specific.
 */
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";

export type PeriodType = "annual" | "quarterly" | "monthly";
export const PERIOD_TYPES: PeriodType[] = ["annual", "quarterly", "monthly"];
export const PERIOD_LABEL: Record<PeriodType, string> = { annual: "Annual", quarterly: "Quarterly", monthly: "Monthly" };
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ORD = ["first", "second", "third", "fourth"];

export interface PeriodLike { periodType: PeriodType; year: number; quarter?: number | null; month?: number | null }

/** Months (1-12, calendar) covered by a fiscal quarter, given the month the fiscal year starts. */
export function quarterMonths(q: number, fyStartMonth = 1) {
  return [0, 1, 2].map((i) => ((fyStartMonth - 1 + (q - 1) * 3 + i) % 12) + 1);
}

/** Short period label: "2024", "Q2 2025", "March 2026". */
export function periodLabel(p: PeriodLike) {
  if (p.periodType === "quarterly") return `Q${p.quarter ?? 1} ${p.year}`;
  if (p.periodType === "monthly") return `${MONTHS[(p.month ?? 1) - 1]} ${p.year}`;
  return String(p.year);
}

/** Long label: "Annual report 2024", "Quarterly report · Q2 2025 (April–June)", "Monthly report · March 2026". */
export function periodLong(p: PeriodLike, fyStartMonth = 1) {
  if (p.periodType === "quarterly") { const m = quarterMonths(p.quarter ?? 1, fyStartMonth); return `Quarterly report · Q${p.quarter} ${p.year} (${MONTHS[m[0] - 1]}–${MONTHS[m[2] - 1]})`; }
  if (p.periodType === "monthly") return `Monthly report · ${periodLabel(p)}`;
  return `Annual report ${p.year}`;
}

/** Extra words for the search index, so "Q2 2025 report", "second quarter 2025" or "annual report 2024" all match. */
export function periodKeywords(p: PeriodLike, fyStartMonth = 1) {
  const w = [PERIOD_LABEL[p.periodType], p.periodType, "report", "M&E report", String(p.year)];
  if (p.periodType === "annual") w.push(`annual report ${p.year}`, `${p.year} annual`, "yearly");
  if (p.periodType === "quarterly" && p.quarter) {
    const m = quarterMonths(p.quarter, fyStartMonth);
    w.push(`Q${p.quarter}`, `Q${p.quarter} ${p.year}`, `${p.year} Q${p.quarter}`, `${p.year}-Q${p.quarter}`, `${ORD[p.quarter - 1]} quarter`, "quarter", ...m.map((x) => MONTHS[x - 1]));
  }
  if (p.periodType === "monthly" && p.month) w.push(MONTHS[p.month - 1], MONTHS[p.month - 1].slice(0, 3), `${p.year}-${String(p.month).padStart(2, "0")}`, "month");
  return [...new Set(w)].join(" ");
}

/** Sort key: later periods first. A year's annual report sorts after its December monthly. */
export const periodSortKey = (p: PeriodLike) => p.year * 100 + (p.periodType === "annual" ? 13 : p.periodType === "quarterly" ? (p.quarter ?? 1) * 3 : p.month ?? 1);

/** At the same period end, the broader report comes first (a quarter before its last month). */
const TYPE_RANK: Record<PeriodType, number> = { annual: 0, quarterly: 1, monthly: 2 };

export interface PeriodFilter { type?: PeriodType | ""; year?: number | null; quarter?: number | null; month?: number | null }

/** Read the period filter from URL params, ignoring anything invalid. */
export function parsePeriodFilter(sp: Record<string, string | string[] | undefined>): PeriodFilter {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const t = one(sp.type) as PeriodType;
  const n = (v: string, lo: number, hi: number) => { const x = Number(v); return Number.isInteger(x) && x >= lo && x <= hi ? x : null; };
  return { type: PERIOD_TYPES.includes(t) ? t : "", year: n(one(sp.year), 1900, 2999), quarter: n(one(sp.quarter), 1, 4), month: n(one(sp.month), 1, 12) };
}

/**
 * Apply a period filter, newest first. A quarter filter also keeps the monthly reports inside that quarter,
 * unless the type filter says otherwise; a month filter keeps only that month.
 */
export function filterByPeriod<T extends PeriodLike>(rows: T[], f: PeriodFilter, fyStartMonth = 1): T[] {
  return rows.filter((r) => {
    if (f.type && r.periodType !== f.type) return false;
    if (f.year && r.year !== f.year) return false;
    if (f.quarter) {
      if (r.periodType === "annual") return false;
      if (r.periodType === "quarterly" && r.quarter !== f.quarter) return false;
      if (r.periodType === "monthly" && !quarterMonths(f.quarter, fyStartMonth).includes(r.month ?? 0)) return false;
    }
    if (f.month && (r.periodType !== "monthly" || r.month !== f.month)) return false;
    return true;
  }).sort((a, b) => periodSortKey(b) - periodSortKey(a) || TYPE_RANK[a.periodType] - TYPE_RANK[b.periodType]);
}

export const reportSlug = (p: PeriodLike, extra = "") => [p.periodType, p.year, p.periodType === "quarterly" ? `q${p.quarter}` : p.periodType === "monthly" ? String(p.month).padStart(2, "0") : "", extra].filter(Boolean).join("-").toLowerCase().replace(/[^a-z0-9-]+/g, "-");

export type MeReport = typeof schema.meReports.$inferSelect;

export async function publishedReports(): Promise<MeReport[]> {
  return db.select().from(schema.meReports).where(eq(schema.meReports.lifecycle, "published")).orderBy(desc(schema.meReports.publishedAt));
}

export async function reportBySlug(slug: string, publicOnly = true): Promise<MeReport | null> {
  const [r] = await db.select().from(schema.meReports).where(publicOnly ? and(eq(schema.meReports.slug, slug), eq(schema.meReports.lifecycle, "published")) : eq(schema.meReports.slug, slug));
  return r ?? null;
}

/** Latest published report of each period type (home page and office page). */
export async function latestByType() {
  const all = filterByPeriod(await publishedReports(), {});
  return PERIOD_TYPES.map((t) => all.find((r) => r.periodType === t)).filter((x): x is MeReport => !!x);
}
