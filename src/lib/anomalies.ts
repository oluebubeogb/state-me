/** Rule-based anomaly flags (nightly in the worker, or on demand). People confirm or dismiss them. */
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadSettings } from "./settings";
import { expectedProgress, financialProgress } from "./budget-math";

export interface AnomalyHit { rule: string; projectId: string; severity: "high" | "medium" | "low"; message: string; data: Record<string, number | string | null> }

export interface ProjectFacts {
  id: string; code: string; title: string; status: string; physicalProgress: number; contractSum: number; paid: number; spent: number;
  startDate: string | null; endDate: string | null; lastProgressAt: Date | null;
}

/** Pure: which rules does a project trip? */
export function detect(p: ProjectFacts, rules: { stalledDays: number; spendProgressGap: number }, today = new Date()): AnomalyHit[] {
  const hits: AnomalyHit[] = [];
  const fin = financialProgress(p.paid, p.contractSum);
  if (p.contractSum > 0 && fin - p.physicalProgress > rules.spendProgressGap) {
    hits.push({ rule: "payment_above_progress", projectId: p.id, severity: fin - p.physicalProgress > 50 ? "high" : "medium", message: `${p.code}: paid ${Math.round(fin)}% of the contract but only ${Math.round(p.physicalProgress)}% built.`, data: { financial: Math.round(fin), physical: Math.round(p.physicalProgress) } });
  }
  const spentPct = p.contractSum > 0 ? (p.spent / p.contractSum) * 100 : 0;
  if (p.spent > p.paid * 1.2 && spentPct - p.physicalProgress > rules.spendProgressGap) {
    hits.push({ rule: "spend_vs_progress", projectId: p.id, severity: "medium", message: `${p.code}: expenditure booked to the project (${Math.round(spentPct)}% of contract) runs well ahead of progress (${Math.round(p.physicalProgress)}%).`, data: { spentPct: Math.round(spentPct), physical: Math.round(p.physicalProgress) } });
  }
  if (p.status === "ongoing") {
    const last = p.lastProgressAt ? p.lastProgressAt.getTime() : p.startDate ? new Date(p.startDate).getTime() : null;
    const days = last ? Math.floor((today.getTime() - last) / 86400_000) : null;
    if (days != null && days > rules.stalledDays) hits.push({ rule: "stalled", projectId: p.id, severity: days > rules.stalledDays * 2 ? "high" : "medium", message: `${p.code}: no progress recorded for ${days} days.`, data: { days } });
  }
  const exp = expectedProgress(p.startDate, p.endDate, today);
  if (p.status !== "completed" && p.endDate && new Date(p.endDate) < today && p.physicalProgress < 100) {
    hits.push({ rule: "overdue", projectId: p.id, severity: p.physicalProgress < 50 ? "high" : "low", message: `${p.code}: past its end date at ${Math.round(p.physicalProgress)}% complete.`, data: { expected: exp == null ? null : Math.round(exp) } });
  }
  return hits;
}

export async function projectFacts(): Promise<ProjectFacts[]> {
  const ps = await db.select().from(schema.projects).where(sql`${schema.projects.lifecycle} <> 'trashed'`);
  const paid = await db.select({ p: schema.payments.projectId, s: sql<number>`sum(${schema.payments.amount})::float` }).from(schema.payments).where(eq(schema.payments.status, "paid")).groupBy(schema.payments.projectId);
  const spent = await db.select({ p: schema.expenditures.projectId, s: sql<number>`sum(${schema.expenditures.amount})::float` }).from(schema.expenditures).groupBy(schema.expenditures.projectId);
  const pm = new Map(paid.map((x) => [x.p, x.s])), sm = new Map(spent.map((x) => [x.p, x.s]));
  return ps.map((p) => ({ id: p.id, code: p.code, title: p.title, status: p.status, physicalProgress: p.physicalProgress, contractSum: p.contractSum, paid: pm.get(p.id) ?? 0, spent: sm.get(p.id) ?? 0, startDate: p.startDate, endDate: p.endDate, lastProgressAt: p.lastProgressAt }));
}

/** Upsert current hits; clear open flags that no longer apply. Dismissed/confirmed decisions are kept. */
export async function scanAnomalies(today = new Date()) {
  const s = await loadSettings();
  const facts = await projectFacts();
  const hits = facts.flatMap((p) => detect(p, s.rules, today));
  const keys = new Set(hits.map((h) => `${h.rule}:${h.projectId}`));
  const existing = await db.select().from(schema.anomalies);
  for (const h of hits) {
    await db.insert(schema.anomalies).values({ rule: h.rule, projectId: h.projectId, severity: h.severity, message: h.message, data: h.data })
      .onConflictDoUpdate({ target: [schema.anomalies.rule, schema.anomalies.projectId], set: { severity: h.severity, message: h.message, data: h.data, updatedAt: new Date() } });
  }
  for (const e of existing) if (e.status === "open" && e.projectId && !keys.has(`${e.rule}:${e.projectId}`)) await db.delete(schema.anomalies).where(and(eq(schema.anomalies.id, e.id), eq(schema.anomalies.status, "open")));
  return hits.length;
}
