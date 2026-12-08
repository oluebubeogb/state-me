/**
 * Plain-language page summaries ("In plain words") at the top of major pages. Stored as narratives of kind
 * page_summary with scope {page, id}; they follow the normal lifecycle, so the public only ever sees a
 * human-approved (published) summary. Figures are live [[tokens]]; AI (optional) only rewords around them.
 */
import { inSentence } from "@/lib/text";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSettings } from "./settings";
import { getLookups } from "./lookups";
import { measureTotal, indicatorSummaries, type FactOpts } from "./explore";
import { toQuery, type Filters } from "./drill";
import { runModel, chatInput, parseJson } from "./ai/replicate";
import { audit } from "./audit";
import { can, type Actor } from "./rbac";

export type SummaryPage = "home" | "open_data" | "dashboard" | "project" | "mda" | "area" | "indicator";
export const SUMMARY_PAGES: SummaryPage[] = ["home", "open_data", "dashboard", "project", "mda", "area", "indicator"];

export async function getSummary(page: SummaryPage, id: string, publicOnly: boolean) {
  const rows = await db.select().from(schema.narratives).where(and(eq(schema.narratives.kind, "page_summary"), sql`${schema.narratives.scope}->>'page' = ${page}`, sql`coalesce(${schema.narratives.scope}->>'id','') = ${id}`,
    publicOnly ? eq(schema.narratives.lifecycle, "published") : sql`${schema.narratives.lifecycle} not in ('trashed','archived')`)).orderBy(desc(schema.narratives.updatedAt)).limit(5);
  // Staff see the published one if any, else the newest draft.
  return rows.find((r) => r.lifecycle === "published") ?? rows[0] ?? null;
}

/** Split stored body into a headline and paragraphs. */
export function splitSummary(body: string) {
  const parts = body.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
  const headline = parts[0]?.startsWith("## ") ? parts.shift()!.slice(3) : null;
  return { headline, paras: parts };
}

const T = (m: string, f: Filters = {}, suffix?: string) => `[[${m}${toQuery(f)}${suffix ? `|${suffix}` : ""}]]`;

/** Rules draft with live tokens. Headline wording is chosen from ratios but carries no numbers. */
export async function rulesSummary(page: SummaryPage, id: string): Promise<{ headline: string; paras: string[]; facts: string[] }> {
  const s = await getSettings(), lk = await getLookups();
  const o: FactOpts = { publicOnly: true, base: "public" };
  const fy = lk.fys.find((x) => x.isCurrent) ?? lk.fys.at(-1);
  const F: Filters = fy ? { fy: fy.id } : {};
  const ratio = (a: number, b: number) => (b ? a / b : 0);
  const plural = inSentence(s.areaLevels[0]?.plural ?? "areas");
  if (page === "home" || page === "open_data" || page === "dashboard") {
    const [bud, rel, sp, n, red, green] = await Promise.all([measureTotal("budget.revised", F, s, lk, o), measureTotal("budget.released", F, s, lk, o), measureTotal("budget.spent", F, s, lk, o), measureTotal("projects.count", {}, s, lk, o), measureTotal("projects.count", { rag: "red" }, s, lk, o), measureTotal("projects.count", { rag: "green" }, s, lk, o)]);
    const headline = ratio(rel, bud) >= 0.5 ? (ratio(red, n) > 0.25 ? "More money is reaching sites, but too many projects need attention." : "Money is flowing and most projects are on track.") : ratio(red, n) > 0.25 ? "Releases are slow and a number of projects are behind." : "Releases are slow, but most projects are holding up.";
    return { headline, facts: [`budget ${bud}`, `released ${rel}`, `spent ${sp}`, `projects ${n}`, `red ${red}`, `green ${green}`], paras: [
      `So far in ${fy?.label ?? "this year"}, the government has released ${T("budget.released", F)} of a ${T("budget.revised", F)} budget, and ${T("budget.spent", F)} has actually been spent.`,
      `Monitoring officers are tracking ${T("projects.count", {}, "projects")}: ${T("projects.count", { rag: "green" })} are on track and ${T("projects.count", { rag: "red" })} are behind. Residents have sent ${T("reports.count", {}, "reports")}, and each one gets a tracking code and a public reply.`,
      page === "open_data" ? "Every figure on this page opens its own breakdown, down to the individual record, and can be downloaded." : `Every figure opens its own breakdown, by ${plural}, MDA and project.`,
    ] };
  }
  if (page === "project") {
    const [p] = await db.select({ p: schema.projects, area: schema.areas.name }).from(schema.projects).leftJoin(schema.areas, eq(schema.areas.id, schema.projects.areaId)).where(eq(schema.projects.id, id));
    if (!p) throw new Error("Project not found");
    const pays = await db.select().from(schema.payments).where(eq(schema.payments.projectId, id));
    const paid = pays.filter((x) => x.status === "paid").reduce((a, x) => a + Number(x.amount), 0);
    const fin = ratio(paid, Number(p.p.contractSum)) * 100, phys = p.p.physicalProgress;
    const headline = phys >= 100 ? "The works are finished." : phys >= 75 ? "The works are nearly finished." : phys >= 30 ? "Work is well under way." : "Work is at an early stage.";
    return { headline, facts: [`progress ${phys}`, `paid share ${fin.toFixed(0)}`, `status ${p.p.status}`], paras: [
      `Monitoring officers have verified [[project.progress:${id}]] of the works${p.area ? ` in ${p.area}` : ""}. The contractor has been paid [[project.paid:${id}]] of a [[project.contract:${id}]] contract, so payments are ${fin > phys + 10 ? "ahead of the verified work and are being watched" : "following the verified work, not running ahead of it"}.`,
    ] };
  }
  if (page === "mda") {
    const m = lk.mdas.find((x) => x.id === id); if (!m) throw new Error("MDA not found");
    const f = { ...F, mda: id };
    const [bud, sp, n, red] = await Promise.all([measureTotal("budget.revised", f, s, lk, o), measureTotal("budget.spent", f, s, lk, o), measureTotal("projects.count", { mda: id }, s, lk, o), measureTotal("projects.count", { mda: id, rag: "red" }, s, lk, o)]);
    const headline = ratio(sp, bud) >= 0.5 ? `${m.shortName || m.name} is spending its budget at a steady pace.` : `${m.shortName || m.name} has spent less than half of its budget so far.`;
    return { headline, facts: [`budget ${bud}`, `spent ${sp}`, `projects ${n}`, `red ${red}`], paras: [
      `In ${fy?.label ?? "this year"}, ${m.name} has spent ${T("budget.spent", f)} of a ${T("budget.revised", f)} working budget.`,
      `It runs ${T("projects.count", { mda: id }, "projects")}, of which ${T("projects.count", { mda: id, rag: "red" })} are behind schedule.`,
    ] };
  }
  if (page === "area") {
    const a = lk.areaById.get(id); if (!a) throw new Error("Area not found");
    const f = { ...F, area: id };
    const [bud, n, red, rep] = await Promise.all([measureTotal("budget.revised", f, s, lk, o), measureTotal("projects.count", { area: id }, s, lk, o), measureTotal("projects.count", { area: id, rag: "red" }, s, lk, o), measureTotal("reports.count", { area: id }, s, lk, o)]);
    const headline = n === 0 ? `No tracked projects in ${a.name} yet.` : ratio(red, n) > 0.3 ? `Several projects in ${a.name} need attention.` : `Most projects in ${a.name} are on track.`;
    return { headline, facts: [`budget ${bud}`, `projects ${n}`, `red ${red}`, `reports ${rep}`], paras: [
      `${a.name} has ${T("projects.count", { area: id }, "tracked projects")}; ${T("projects.count", { area: id, rag: "red" })} are behind schedule.${bud ? ` Budget lines located here add up to ${T("budget.revised", f)} this year.` : ""}`,
      `Residents here have sent ${T("reports.count", { area: id }, "reports")} to the monitoring team.`,
    ] };
  }
  const i = (await indicatorSummaries({ publicOnly: true })).find((x) => x.indicator.id === id);
  if (!i) throw new Error("Indicator not found or not published");
  const headline = i.status === "on_track" ? "This result is on track." : i.status === "at_risk" ? "This result is at risk of missing its target." : i.status === "off_track" ? "This result is off track." : "Not enough verified data yet.";
  return { headline, facts: [`status ${i.status}`], paras: [`The latest verified value${i.period ? ` (${i.period})` : ""} is [[indicator.latest:${id}]] against a target of [[indicator.target:${id}]], from a baseline of [[indicator.baseline:${id}]].`] };
}

/** Draft (or redraft) a summary. Always lands as a draft for human review. */
export async function draftSummary(actor: Actor, page: SummaryPage, id: string) {
  if (!can(actor, "content.edit")) throw new Error("Not allowed");
  const r = await rulesSummary(page, id);
  let { headline, paras } = r, source: "rules" | "ai" = "rules";
  const tokens = paras.join(" ").match(/\[\[[^\]]+\]\]/g) ?? [];
  const ai = await runModel("summary.draft", "text", chatInput(`Rewrite this public summary in warm, plain English for ordinary residents (no jargon). Keep every [[...]] token exactly as written and do NOT write any other numbers. Keep it under 90 words.
Headline: ${headline}
Text: ${paras.join(" ")}
Reply only JSON {"headline": "...", "paragraphs": ["..."]}`, 400), { entityType: "page_summary", entityId: id || page, requestedBy: actor.id });
  if (ai.ok && ai.text) {
    const j = parseJson<{ headline?: string; paragraphs?: string[] }>(ai.text);
    const text = (j?.paragraphs ?? []).join(" ");
    const kept = tokens.every((t) => text.includes(t));
    const noNums = !/\d/.test(text.replace(/\[\[[^\]]+\]\]/g, "")) && !/\d/.test(j?.headline ?? "");
    if (j?.paragraphs?.length && kept && noNums) { paras = j.paragraphs; headline = j.headline || headline; source = "ai"; }
  }
  const s = await getSettings(), lk = await getLookups(); void s;
  const fy = lk.fys.find((x) => x.isCurrent) ?? lk.fys.at(-1);
  const [row] = await db.insert(schema.narratives).values({ kind: "page_summary", period: fy?.label ?? "current", scope: { page, id }, body: [`## ${headline}`, ...paras].join("\n\n"), source, lifecycle: "draft", authorId: actor.id }).returning();
  await audit({ actorId: actor.id, action: "page_summary.draft", entityType: "narrative", entityId: row.id, meta: { page, id, source } });
  return row;
}
