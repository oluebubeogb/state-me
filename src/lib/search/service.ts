/** Search entry point used by /api/search and /search: hits grouped for the palette, plus an optional answer. */
import type { Actor } from "../rbac";
import { searchDocs, typesForGroup, TYPE_GROUP, type SearchMode, type Hit } from "./query";
import { answerFor, type Answer } from "./answer";

export interface Group { key: string; label: string; items: { title: string; sub: string; href: string; thumb?: string; tag?: string }[]; total: number }
export interface Result { query: string; answer?: Answer; groups: Group[]; photos: { src: string; caption: string; href: string }[]; hits: Hit[] }

const ORDER = ["project", "story", "budget", "place", "mda", "indicator", "report", "news", "document", "evaluation", "photo"];

export async function runSearch(o: { q: string; mode: SearchMode; actor: Actor | null; group?: string; answer?: boolean; perGroup?: number }): Promise<Result> {
  const q = o.q.trim().slice(0, 200);
  if (q.length < 2) return { query: q, groups: [], photos: [], hits: [] };
  const hits = await searchDocs({ q, mode: o.mode, actor: o.actor, types: typesForGroup(o.group ?? "all"), limit: o.group && o.group !== "all" ? 100 : 80 });
  const by = new Map<string, Group>();
  for (const h of hits) {
    const g = TYPE_GROUP[h.entityType]; if (!g) continue;
    const key = h.entityType === "mda" ? "mda" : g.key;
    const label = h.entityType === "mda" ? "MDAs" : g.label;
    const e = by.get(key) ?? { key, label, items: [], total: 0 };
    e.total++;
    if (e.items.length < (o.perGroup ?? 5)) e.items.push({ title: h.title, sub: h.sub, href: h.href, thumb: h.thumb ?? undefined });
    by.set(key, e);
  }
  const groups = [...by.values()].filter((g) => g.key !== "photo").sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  const photos = hits.filter((h) => h.entityType === "photo" && h.thumb).slice(0, 8).map((h) => ({ src: h.thumb!, caption: h.title, href: h.href }));
  const answer = o.answer ? (await answerFor(q, hits, { mode: o.mode, actor: o.actor })) ?? undefined : undefined;
  return { query: q, answer, groups, photos, hits };
}
