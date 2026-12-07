/**
 * Answer card for search. Figures come ONLY from database queries (measureTotal over the drill-down
 * catalogue); the model, when configured, may only reword around placeholders and must cite the documents
 * it was given. Without AI, figure questions still get a templated answer; other questions get none.
 */
import { getSettings } from "../settings";
import { getLookups, type Lookups } from "../lookups";
import { measureTotal, MEASURES, type MeasureKey, type FactOpts } from "../explore";
import { toQuery, type Filters } from "../drill";
import { money, num } from "../format";
import { runModel, chatInput, parseJson, aiStatus } from "../ai/replicate";
import type { Actor } from "../rbac";
import type { Hit } from "./query";
import { TYPE_GROUP } from "./query";

export interface Answer { question: string; parts: (string | { text: string; href: string })[]; sources: { label: string; href: string; kind: string }[]; drills: { label: string; href: string }[]; by: "rules" | "ai" }

const has = (t: string, ...w: string[]) => w.some((x) => t.includes(x));

/** Map a question to a measure + filters using configured names. Returns null when it isn't a figure question. */
export function parseFigure(q: string, lk: Lookups): { measure: MeasureKey; f: Filters; what: string[] } | null {
  const t = ` ${q.toLowerCase()} `;
  let measure: MeasureKey | null = null;
  if (has(t, "spent", "spend", "expenditure")) measure = "budget.spent";
  else if (has(t, "released", "release")) measure = "budget.released";
  else if (has(t, "revised")) measure = "budget.revised";
  else if (has(t, "budget", "appropriat", "allocat")) measure = "budget.appropriation";
  else if (has(t, "paid", "payment")) measure = "projects.paid";
  else if (has(t, "contract value", "contract sum", "worth")) measure = "projects.contract";
  else if (has(t, "how many", "number of", "count") && has(t, "report", "complaint")) measure = "reports.count";
  else if (has(t, "how many", "number of", "count") && has(t, "project")) measure = "projects.count";
  else if (has(t, "behind schedule", "off track", "off-track", "delayed")) measure = "projects.count";
  if (!measure) return null;
  const f: Filters = {}, what: string[] = [];
  const def = MEASURES[measure];
  const allow = (d: string) => (def.dims as string[]).includes(d);
  if (has(t, "behind schedule", "off track", "off-track", "delayed") && allow("rag")) { f.rag = "red"; what.push("off track"); }
  if (has(t, "completed") && allow("status")) { f.status = "completed"; what.push("completed"); }
  const word = (name: string) => new RegExp(`\\b${name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t);
  const area = [...lk.areas].sort((a, b) => b.name.length - a.name.length).find((a) => a.name.length > 2 && word(a.name));
  if (area && allow("area")) { f.area = area.id; what.push(`in ${area.name}`); }
  const mda = lk.mdas.find((m) => word(m.name) || (m.shortName && m.shortName.length > 2 && word(m.shortName)));
  if (mda && allow("mda")) { f.mda = mda.id; what.push(`for ${mda.shortName || mda.name}`); }
  const sector = lk.sectors.find((s) => s.name.split(/[^a-zA-Z]+/).filter((w) => w.length > 4).some((w) => word(w)));
  if (sector && !mda && allow("sector")) { f.sector = sector.id; what.push(`in ${sector.name}`); }
  const fy = lk.fys.find((x) => t.includes(x.label.toLowerCase())) ?? (def.family === "budget" ? lk.fys.find((x) => x.isCurrent) ?? lk.fys.at(-1) : undefined);
  if (fy && allow("fy")) { f.fy = fy.id; what.push(`in ${fy.label}`); }
  if (has(t, "this quarter") && allow("quarter")) { const qn = String(Math.floor(new Date().getMonth() / 3) + 1); f.quarter = qn; what.push(`in Q${qn}`); }
  return { measure, f, what };
}

export async function answerFor(q: string, hits: Hit[], o: { mode: "public" | "internal"; actor: Actor | null }): Promise<Answer | null> {
  const s = await getSettings(), lk = await getLookups();
  const pub = o.mode === "public" || !o.actor;
  const fo: FactOpts = pub ? { publicOnly: true, base: "public" } : { publicOnly: false, base: "internal", actor: o.actor };
  const sources = hits.slice(0, 5).map((h) => ({ label: h.title, href: h.href, kind: TYPE_GROUP[h.entityType]?.key ?? "document" }));
  const fig = parseFigure(q, lk);
  const st = await aiStatus();
  if (fig) {
    const v = await measureTotal(fig.measure, fig.f, s, lk, fo);
    const def = MEASURES[fig.measure];
    const text = def.money ? money(v, s.profile.currency) : num(v);
    const href = `${pub ? "/open-data/explore" : "/explore"}/${fig.measure}${toQuery(fig.f)}`;
    const label = `${def.label}${fig.what.length ? " " + fig.what.join(" ") : ""}`;
    let parts: Answer["parts"] = [`${label}: `, { text, href }, "."];
    let by: Answer["by"] = "rules";
    if (st.available) {
      const r = await runModel("search.answer", "fast", chatInput(`Write one short plain-English sentence answering the question. Use the placeholder {{F}} exactly once for the figure. Do not write any other numbers.\nQuestion: ${q.slice(0, 300)}\nFigure meaning: ${label}`, 80), { entityType: "search", requestedBy: o.actor?.id ?? null });
      const sent = r.ok && r.text ? r.text.trim().replace(/^"|"$/g, "") : "";
      if (sent.includes("{{F}}") && !/\d/.test(sent.replace("{{F}}", ""))) { const [a, b] = sent.split("{{F}}"); parts = [a, { text, href }, b]; by = "ai"; }
    }
    return { question: q, parts, sources, drills: [{ label: `Break down ${def.label.toLowerCase()}`, href }], by };
  }
  if (!st.available || !hits.length) return null;
  const docs = hits.slice(0, 6);
  const r = await runModel("search.answer", "text", chatInput(`Answer the question in at most 2 sentences using ONLY the numbered documents. Do not state any numbers. Cite documents by number.\nQuestion: ${q.slice(0, 300)}\n${docs.map((d, i) => `[${i + 1}] ${d.title} (${d.sub}): ${d.snippet || d.body.slice(0, 300)}`).join("\n")}\nReply only JSON {"answer": "...", "cites": [numbers]}`, 220), { entityType: "search", requestedBy: o.actor?.id ?? null });
  const j = r.ok && r.text ? parseJson<{ answer?: string; cites?: number[] }>(r.text) : null;
  if (!j?.answer) return null;
  const cites = (j.cites ?? []).filter((n) => n >= 1 && n <= docs.length);
  if (!cites.length) return null;
  const answer = j.answer.replace(/\[\d+\]/g, "").replace(/\d[\d,.]*/g, "").replace(/\s{2,}/g, " ").trim();
  return { question: q, parts: [answer], sources: cites.map((n) => ({ label: docs[n - 1].title, href: docs[n - 1].href, kind: TYPE_GROUP[docs[n - 1].entityType]?.key ?? "document" })), drills: [], by: "ai" };
}
