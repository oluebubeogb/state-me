/**
 * Natural-language questions over the dashboards. Answers come ONLY from named, parameterised DB queries
 * (the catalog below); the model may pick the query and phrase the answer from its rows, nothing else.
 * Every answer lists its query and the rows with drill-down links as sources.
 */
import { inSentence } from "@/lib/text";
import { db, schema } from "@/db";
import { loadSettings } from "./settings";
import { loadLookups } from "./lookups";
import { explore, indicatorSummaries, projectRows } from "./explore";
import { projectRag } from "./budget-math";
import { levelLabel } from "./profile";
import { money, pct, num } from "./format";
import { toQuery } from "./drill";
import { runModel, parseJson, chatInput } from "./ai/replicate";
import { audit } from "./audit";
import { scopeOf, type Actor } from "./rbac";

export interface QaRow { label: string; value: string; href: string }
export interface QaAnswer { question: string; intent: string; queryLabel: string; answer: string; rows: QaRow[]; routedBy: "rules" | "ai"; phrasedBy: "rules" | "ai" }

type Intent = "stalled_by_area" | "red_by_area" | "red_by_mda" | "budget_perf_low" | "budget_perf_high" | "reports_by_area" | "reports_by_mda" | "indicators_off_track" | "payments_above_progress" | "largest_projects";
const CATALOG: Record<Intent, { label: string; words: string[] }> = {
  stalled_by_area: { label: "Stalled projects (no progress for longer than the stalled-days rule) by top-level area", words: ["stalled", "stuck", "no progress", "abandon"] },
  red_by_area: { label: "Off-track (red) projects by top-level area", words: ["off track", "red", "behind", "delayed"] },
  red_by_mda: { label: "Off-track (red) projects by MDA", words: ["mda", "ministry", "agency", "off track", "red", "behind"] },
  budget_perf_low: { label: "MDAs with the lowest budget performance (spent / working budget)", words: ["lowest", "worst", "poor", "under", "budget", "performance", "spend", "absorption"] },
  budget_perf_high: { label: "MDAs with the highest budget performance", words: ["highest", "best", "top", "budget", "performance", "spend"] },
  reports_by_area: { label: "Open citizen reports by top-level area", words: ["citizen", "complaint", "report", "feedback", "area", "where"] },
  reports_by_mda: { label: "Open citizen reports by assigned MDA", words: ["citizen", "complaint", "report", "feedback", "mda", "ministry"] },
  indicators_off_track: { label: "Results indicators off track or at risk", words: ["indicator", "target", "result", "outcome", "kpi", "off track"] },
  payments_above_progress: { label: "Projects where payments run ahead of physical progress", words: ["payment", "paid", "overpaid", "ahead", "contractor", "money"] },
  largest_projects: { label: "Largest projects by contract sum", words: ["largest", "biggest", "expensive", "contract sum", "value"] },
};

export function routeByRules(q: string, topLevelWords: string[]): Intent {
  const t = q.toLowerCase();
  let best: { i: Intent; s: number } = { i: "red_by_area", s: -1 };
  for (const [i, def] of Object.entries(CATALOG) as [Intent, (typeof CATALOG)[Intent]][]) {
    let s = def.words.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0);
    if (i.endsWith("_by_area") && topLevelWords.some((w) => t.includes(w))) s += 1.5;
    if (i.endsWith("_by_mda") && /\b(mda|ministr|agenc)/.test(t)) s += 1.5;
    if (s > best.s) best = { i, s };
  }
  return best.i;
}

export async function ask(question: string, actor: Actor): Promise<QaAnswer> {
  const s = await loadSettings();
  const lk = await loadLookups();
  const top = s.areaLevels[0];
  const words = [top.label.toLowerCase(), top.plural.toLowerCase()];
  let intent = routeByRules(question, words), routedBy: "rules" | "ai" = "rules";
  const route = await runModel("qa.route", "fast", chatInput(`Pick the query that answers the question. Queries:\n${Object.entries(CATALOG).map(([k, v]) => `${k}: ${v.label}`).join("\n")}\n("${top.plural}" are the top-level areas.)\nQuestion: "${question.slice(0, 300)}"\nReply only JSON {"intent": "<key>"}`, 40), { entityType: "qa", requestedBy: actor.id });
  const j = route.ok && route.text ? parseJson<{ intent?: string }>(route.text) : null;
  if (j?.intent && j.intent in CATALOG) { intent = j.intent as Intent; routedBy = "ai"; }

  const c = s.profile.currency;
  const sc = scopeOf(actor);
  const rows: QaRow[] = [];
  const topOf = (path: string | null) => (path ? path.split("/").filter(Boolean)[0] ?? null : null);
  const areaName = (id: string | null) => (id ? lk.areaById.get(id)?.name ?? "?" : "Statewide / not located");
  const ps = (await projectRows({ publicOnly: false })).filter((p) => (!sc.mdaId || p.mda === sc.mdaId) && (!sc.areaPath || (p.areaPath ?? "").startsWith(sc.areaPath)));
  const count = (keys: (string | null)[]) => { const m = new Map<string | null, number>(); keys.forEach((k) => m.set(k, (m.get(k) ?? 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]); };

  if (intent === "stalled_by_area" || intent === "payments_above_progress") {
    const rule = intent === "stalled_by_area" ? "stalled" : "payment_above_progress";
    const an = (await db.select().from(schema.anomalies)).filter((a) => a.rule === rule && a.status !== "dismissed");
    const pm = new Map(ps.map((p) => [p.id, p]));
    const hit = an.map((a) => pm.get(a.projectId!)).filter(Boolean) as typeof ps;
    if (intent === "stalled_by_area") for (const [k, n] of count(hit.map((p) => topOf(p.areaPath)))) rows.push({ label: areaName(k), value: `${n} stalled`, href: `/anomalies?rule=stalled${k ? `&area=${k}` : ""}` });
    else for (const a of an.filter((x) => pm.has(x.projectId!)).slice(0, 15)) rows.push({ label: a.message, value: a.severity, href: `/projects/${a.projectId}` });
  } else if (intent === "red_by_area" || intent === "red_by_mda") {
    const red = ps.filter((p) => projectRag(p, s.rules) === "red");
    const keys = intent === "red_by_area" ? red.map((p) => topOf(p.areaPath)) : red.map((p) => p.mda);
    for (const [k, n] of count(keys)) rows.push({ label: intent === "red_by_area" ? areaName(k) : lk.byId.get(k ?? "")?.name ?? "Not assigned", value: `${n} off track`, href: `/explore/projects.count${toQuery({ rag: "red", ...(k ? { [intent === "red_by_area" ? "area" : "mda"]: k } : {}) })}` });
  } else if (intent === "budget_perf_low" || intent === "budget_perf_high") {
    const fy = lk.fys.find((x) => x.isCurrent) ?? lk.fys[lk.fys.length - 1];
    const f = fy ? { fy: fy.id } : {};
    const o = { publicOnly: false, base: "internal" as const, actor };
    const [b, sp] = await Promise.all([explore("budget.revised", f, s, lk, o, "mda"), explore("budget.spent", f, s, lk, o, "mda")]);
    const spent = new Map(sp.groups.map((g) => [g.key, g.value]));
    const list = b.groups.filter((g) => g.value > 0).map((g) => ({ g, perf: ((spent.get(g.key) ?? 0) / g.value) * 100 })).sort((a, z) => (intent === "budget_perf_low" ? a.perf - z.perf : z.perf - a.perf));
    for (const x of list.slice(0, 8)) rows.push({ label: x.g.label, value: `${pct(x.perf, 1)} of ${money(x.g.value, c)}`, href: `/explore/budget.spent${toQuery({ ...f, mda: x.g.key })}` });
  } else if (intent === "reports_by_area" || intent === "reports_by_mda") {
    const rs = (await db.select({ mda: schema.citizenReports.mdaId, status: schema.citizenReports.status, moderation: schema.citizenReports.moderation, path: schema.areas.path }).from(schema.citizenReports).leftJoin(schema.areas, eq(schema.areas.id, schema.citizenReports.areaId)))
      .filter((r) => r.moderation !== "spam" && !["resolved", "closed", "rejected"].includes(r.status) && (!sc.mdaId || r.mda === sc.mdaId) && (!sc.areaPath || (r.path ?? "").startsWith(sc.areaPath)));
    const keys = intent === "reports_by_area" ? rs.map((r) => topOf(r.path)) : rs.map((r) => r.mda);
    for (const [k, n] of count(keys)) rows.push({ label: intent === "reports_by_area" ? areaName(k) : lk.byId.get(k ?? "")?.name ?? "Not yet assigned", value: `${n} open`, href: `/explore/reports.count${toQuery(k ? { [intent === "reports_by_area" ? "area" : "mda"]: k } : {})}` });
  } else if (intent === "indicators_off_track") {
    const inds = (await indicatorSummaries({ publicOnly: false })).filter((i) => (i.status === "off_track" || i.status === "at_risk") && (!sc.mdaId || i.indicator.mdaId === sc.mdaId));
    for (const i of inds.sort((a, b) => (a.achievement ?? 0) - (b.achievement ?? 0))) rows.push({ label: `${i.indicator.code} ${i.indicator.name}`, value: `${i.status.replace("_", " ")}: ${num(i.actual, 1)} vs target ${num(i.target, 1)} (${i.period})`, href: `/results/indicators/${i.indicator.id}` });
  } else if (intent === "largest_projects") {
    for (const p of [...ps].sort((a, b) => b.contractSum - a.contractSum).slice(0, 10)) rows.push({ label: `${p.code} ${p.title}`, value: money(p.contractSum, c), href: `/projects/${p.id}` });
  }

  const lvl = levelLabel(s.areaLevels, 0);
  let answer = rows.length
    ? intent.endsWith("_by_area") ? `${rows[0].label} has the most (${rows[0].value}). ${rows.length} ${inSentence(top.plural)} appear in the result.` : `${rows[0].label}: ${rows[0].value}.${rows.length > 1 ? ` ${rows.length} rows in total.` : ""}`
    : `No records match (${CATALOG[intent].label.toLowerCase()}).`;
  answer = answer.replace("top-level area", lvl);
  let phrasedBy: "rules" | "ai" = "rules";
  if (rows.length) {
    const ph = await runModel("qa.answer", "fast", chatInput(`Answer the question in 1-2 sentences using ONLY these rows. Do not add facts.\nQuestion: ${question}\nRows: ${JSON.stringify(rows.slice(0, 12).map((r) => [r.label, r.value]))}`, 120), { entityType: "qa", requestedBy: actor.id });
    if (ph.ok && ph.text && ph.text.trim().length > 10) { answer = ph.text.trim(); phrasedBy = "ai"; }
  }
  await audit({ actorId: actor.id, action: "qa.ask", entityType: "qa", meta: { question: question.slice(0, 300), intent, routedBy, rows: rows.length } });
  return { question, intent, queryLabel: CATALOG[intent].label.replace("top-level area", lvl), answer, rows, routedBy, phrasedBy };
}
import { eq } from "drizzle-orm";
