/**
 * Live figures inside narrative text. A token such as [[budget.spent?fy=..&mda=..]] or [[project.paid:<id>]]
 * is replaced by the current value from the database and links to its drill-down, so stories and summaries
 * can never drift from the data. Optional suffix: [[projects.count?rag=red|projects]] -> "13 projects".
 */
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSettings } from "./settings";
import { getLookups } from "./lookups";
import { isMeasure, measureTotal, MEASURES, type FactOpts } from "./explore";
import { parseFilters } from "./drill";
import { money, num } from "./format";
import type { Actor } from "./rbac";

export const FIG_RE = /\[\[([a-z]+\.[a-z]+)(?::([0-9a-f-]{36}))?(\?[^|\]]*)?(?:\|([^\]]{1,60}))?\]\]/g;
export type Segment = { t: "text"; text: string } | { t: "fig"; text: string; href: string; title: string };

export async function resolveFigures(text: string, o: { publicOnly: boolean; actor?: Actor | null }): Promise<Segment[]> {
  const s = await getSettings(), lk = await getLookups();
  const fo: FactOpts = o.publicOnly ? { publicOnly: true, base: "public" } : { publicOnly: false, base: "internal", actor: o.actor ?? null };
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(FIG_RE)) {
    const [whole, key, id, query, suffix] = m;
    if (m.index! > last) out.push({ t: "text", text: text.slice(last, m.index) });
    last = m.index! + whole.length;
    const fig = await one(key, id, query ?? "", fo, s, lk, o.publicOnly);
    out.push(fig ? { t: "fig", text: suffix ? `${fig.text} ${suffix}` : fig.text, href: fig.href, title: fig.title } : { t: "text", text: suffix ?? "" });
  }
  if (last < text.length) out.push({ t: "text", text: text.slice(last) });
  return out;
}

async function one(key: string, id: string | undefined, query: string, fo: FactOpts, s: Awaited<ReturnType<typeof getSettings>>, lk: Awaited<ReturnType<typeof getLookups>>, pub: boolean) {
  if (key.startsWith("project.") && id) {
    const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
    if (!p || (pub && p.lifecycle !== "published")) return null;
    const href = pub ? `/open-data/projects/${id}` : `/projects/${id}`;
    if (key === "project.progress") return { text: `${Math.round(p.physicalProgress)}%`, href, title: "Verified physical progress" };
    if (key === "project.contract") return { text: money(Number(p.contractSum), s.profile.currency), href, title: "Contract sum" };
    if (key === "project.paid") {
      const pays = await db.select({ a: schema.payments.amount, st: schema.payments.status }).from(schema.payments).where(eq(schema.payments.projectId, id));
      return { text: money(pays.filter((x) => x.st === "paid").reduce((a, x) => a + Number(x.a), 0), s.profile.currency), href, title: "Paid to the contractor" };
    }
    return null;
  }
  if (key.startsWith("indicator.") && id) {
    const { indicatorSummaries } = await import("./explore");
    const i = (await indicatorSummaries({ publicOnly: pub })).find((x) => x.indicator.id === id);
    if (!i) return null;
    const href = pub ? `/open-data/indicators/${id}` : `/results/indicators/${id}`;
    const unit = i.indicator.unit === "%" ? "%" : ` ${i.indicator.unit}`;
    if (key === "indicator.latest") return i.actual == null ? null : { text: `${num(i.actual, 1)}${unit}`, href, title: `Latest verified value (${i.period})` };
    if (key === "indicator.target") return i.target == null ? null : { text: `${num(i.target, 1)}${unit}`, href, title: "Target" };
    if (key === "indicator.baseline") return i.indicator.baselineValue == null ? null : { text: `${num(Number(i.indicator.baselineValue), 1)}${unit}`, href, title: "Baseline" };
    return null;
  }
  if (!isMeasure(key)) return null;
  const f = parseFilters(new URLSearchParams(query.replace(/^\?/, "")));
  const v = await measureTotal(key, f, s, lk, fo);
  const def = MEASURES[key];
  return { text: def.money ? money(v, s.profile.currency) : num(v), href: `${pub ? "/open-data/explore" : "/explore"}/${key}${query}`, title: def.label };
}

/** Plain text with tokens replaced (for search indexing, exports and AI prompts). */
export async function figuresToText(text: string, o: { publicOnly: boolean }) {
  return (await resolveFigures(text, o)).map((x) => x.text).join("");
}
