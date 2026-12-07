/** Narrative drafts from the data. Rules write a factual draft; AI (optional) rewrites it using only those facts. */
import { db, schema } from "@/db";
import { loadSettings, type AppSettings } from "./settings";
import { loadLookups, type Lookups } from "./lookups";
import { explore, measureTotal, indicatorSummaries, projectRows } from "./explore";
import { totalPerformance, projectRag } from "./budget-math";
import { money, pct } from "./format";
import { runModel, chatInput } from "./ai/replicate";
import { audit } from "./audit";
import type { Filters } from "./drill";

export type NarrativeKind = "budget_quarter" | "project_status" | "executive_brief" | "page_summary";
export const NARRATIVE_LABEL: Record<NarrativeKind, string> = { budget_quarter: "Quarterly budget performance", project_status: "Project status report", executive_brief: "Executive brief", page_summary: "Page summary" };

const o = { publicOnly: false, base: "internal" as const };

export async function budgetFactsFor(s: AppSettings, lk: Lookups, f: Filters) {
  const [budget, released, spent] = await Promise.all([measureTotal("budget.revised", f, s, lk, o), measureTotal("budget.released", f, s, lk, o), measureTotal("budget.spent", f, s, lk, o)]);
  const perf = totalPerformance([{ appropriation: budget, revised: budget, released, spent }]);
  const [byB, byS] = await Promise.all([explore("budget.revised", f, s, lk, o, "mda"), explore("budget.spent", f, s, lk, o, "mda")]);
  const spentBy = new Map(byS.groups.map((g) => [g.key, g.value]));
  const mdaPerf = byB.groups.filter((g) => g.value > 0).map((g) => ({ name: g.label, perf: ((spentBy.get(g.key) ?? 0) / g.value) * 100 })).sort((a, b) => b.perf - a.perf);
  return { budget, released, spent, perf, top: mdaPerf.slice(0, 3), bottom: mdaPerf.slice(-3).reverse() };
}

export async function buildFacts(kind: NarrativeKind, period: string, scope: Filters = {}) {
  const s = await loadSettings();
  const lk = await loadLookups();
  const fy = lk.fys.find((x) => period.startsWith(x.label)) ?? lk.fys.find((x) => x.isCurrent) ?? lk.fys[lk.fys.length - 1];
  const q = /Q([1-4])/.exec(period)?.[1];
  const f: Filters = { ...scope, ...(fy ? { fy: fy.id } : {}) };
  const c = s.profile.currency;
  const lines: string[] = [];
  const facts: Record<string, unknown> = { state: s.profile.name, period };
  if (kind === "budget_quarter" || kind === "executive_brief") {
    const b = await budgetFactsFor(s, lk, q ? f : f);
    Object.assign(facts, { budget: b.budget, released: b.released, spent: b.spent, performancePct: b.perf.performance, releasePct: b.perf.releaseRate, topMdas: b.top, bottomMdas: b.bottom });
    lines.push(`By the end of ${period}, ${money(b.released, c)} of the ${money(b.budget, c)} working budget had been released (${pct(b.perf.releaseRate, 1)}) and ${money(b.spent, c)} spent, a budget performance of ${pct(b.perf.performance, 1)}.`);
    if (q) lines.push(`On a straight-line basis, ${Number(q) * 25}% of the budget would be used by the end of Q${q}.`);
    if (b.top.length) lines.push(`Strongest performers: ${b.top.map((x) => `${x.name} (${pct(x.perf)})`).join(", ")}.`);
    if (b.bottom.length) lines.push(`Weakest performers: ${b.bottom.map((x) => `${x.name} (${pct(x.perf)})`).join(", ")}.`);
  }
  if (kind === "project_status" || kind === "executive_brief") {
    const ps = await projectRows({ publicOnly: false });
    const rag = { green: 0, amber: 0, red: 0, grey: 0 } as Record<string, number>;
    ps.forEach((p) => rag[projectRag(p, s.rules)]++);
    const done = ps.filter((p) => p.status === "completed").length;
    const anomalies = await db.select().from(schema.anomalies);
    const stalled = anomalies.filter((a) => a.rule === "stalled" && a.status !== "dismissed").length;
    const overpaid = anomalies.filter((a) => a.rule === "payment_above_progress" && a.status !== "dismissed").length;
    Object.assign(facts, { projects: ps.length, completed: done, rag, stalled, paymentsAboveProgress: overpaid });
    lines.push(`${ps.length} projects are on the register: ${done} completed, ${rag.green} on track, ${rag.amber} slipping and ${rag.red} off track (${rag.grey} not yet rated).`);
    if (stalled || overpaid) lines.push(`${stalled} project(s) show no recorded progress for a long period and ${overpaid} have payments ahead of physical progress; these are flagged for review.`);
  }
  if (kind === "executive_brief") {
    const inds = await indicatorSummaries({ publicOnly: false });
    const st = { on_track: 0, at_risk: 0, off_track: 0, no_data: 0 } as Record<string, number>;
    inds.forEach((i) => st[i.status]++);
    const open = (await db.select({ status: schema.citizenReports.status, moderation: schema.citizenReports.moderation }).from(schema.citizenReports)).filter((r) => r.moderation !== "spam" && !["resolved", "closed", "rejected"].includes(r.status)).length;
    Object.assign(facts, { indicators: st, openCitizenReports: open });
    lines.push(`Of ${inds.length} results indicators, ${st.on_track} are on track, ${st.at_risk} at risk and ${st.off_track} off track; ${st.no_data} have no approved data yet.`);
    lines.push(`${open} citizen report(s) are open.`);
  }
  return { facts, text: lines.join("\n\n") };
}

export async function draftNarrative(kind: NarrativeKind, period: string, scope: Filters, actorId: string | null) {
  const { facts, text } = await buildFacts(kind, period, scope);
  let body = text, source: "rules" | "ai" = "rules";
  const ai = await runModel("narrative.draft", "text", chatInput(`Write a ${NARRATIVE_LABEL[kind].toLowerCase()} for a state government in plain, formal English (3 short paragraphs).
Use ONLY the facts below. Do not invent numbers, names or causes. Keep every number exactly as given.
FACTS (JSON): ${JSON.stringify(facts)}
DRAFT TO IMPROVE:
${text}`, 700), { entityType: "narrative", requestedBy: actorId });
  if (ai.ok && ai.text && ai.text.trim().length > 80) { body = ai.text.trim(); source = "ai"; }
  const [n] = await db.insert(schema.narratives).values({ kind, period, scope: scope as Record<string, string>, body, source, authorId: actorId }).returning();
  await audit({ actorId, action: "narrative.draft", entityType: "narrative", entityId: n.id, meta: { kind, period, source } });
  return n;
}
