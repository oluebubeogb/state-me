/**
 * Site-wide search. Permission and visibility filters are applied in SQL BEFORE ranking, so a document a
 * viewer may not see can never influence results or answers. Keyword search (Postgres FTS + trigram) always
 * works; vector similarity (pgvector) is fused in with reciprocal-rank fusion when embeddings are configured.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { can, scopeOf, type Actor } from "../rbac";
import { embedText, embedAvailable } from "./embed";

export type SearchMode = "public" | "internal";
export const TYPE_GROUP: Record<string, { key: string; label: string }> = {
  project: { key: "project", label: "Projects" }, story: { key: "story", label: "Stories" }, budget_line: { key: "budget", label: "Budget lines" },
  mda: { key: "mda", label: "MDAs" }, area: { key: "place", label: "Places" }, indicator: { key: "indicator", label: "Indicators" },
  evaluation: { key: "evaluation", label: "Evaluations" }, content_item: { key: "news", label: "News & reports" }, citizen_report: { key: "report", label: "Citizen reports" },
  source_file: { key: "document", label: "Documents" }, me_report: { key: "me_report", label: "M&E reports" }, photo: { key: "photo", label: "Photos" },
};
/** Scope chip (group key) -> entity types. "place" covers areas and MDAs; "document" covers uploads and news. */
export function typesForGroup(key: string): string[] {
  if (!key || key === "all") return [];
  const t = Object.entries(TYPE_GROUP).filter(([, g]) => g.key === key).map(([k]) => k);
  if (key === "place") t.push("mda");
  if (key === "document") t.push("content_item");
  return [...new Set(t)];
}

export interface Hit { entityType: string; entityId: string; chunk: number; title: string; sub: string; href: string; thumb: string | null; score: number; snippet: string; body: string; mdaId: string | null; areaPath: string | null }

const STOP = new Set("a an and are as at be by did do does for from has have how i in is it its many me much of on or show tell than that the their there these this to was were what when where which who why will with".split(" "));
export function terms(q: string) {
  return q.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 1 && !STOP.has(t)).slice(0, 12);
}

/** SQL filter for what this viewer may see. Exported for tests. */
export function visibilityWhere(mode: SearchMode, actor: Actor | null): SQL {
  const pub = sql`(visibility = 'public' and published and public_url <> '')`;
  if (mode === "public" || !actor || !can(actor, "data.read")) return pub;
  const sc = scopeOf(actor);
  const parts: SQL[] = [];
  if (sc.mdaId) parts.push(sql`(mda_id = ${sc.mdaId} or mda_id is null)`);
  if (sc.areaPath) parts.push(sql`(area_path like ${sc.areaPath + "%"} or area_path is null)`);
  // Private source documents: only roles that work with uploads.
  if (!can(actor, "ingest.upload")) parts.push(sql`not restricted`);
  const scoped = parts.length ? sql.join(parts, sql` and `) : sql`true`;
  return sql`((${scoped}) or ${pub})`;
}

export async function searchDocs(o: { q: string; mode: SearchMode; actor: Actor | null; types?: string[]; limit?: number }): Promise<Hit[]> {
  const ts = terms(o.q);
  const raw = o.q.trim().slice(0, 200);
  if (!raw) return [];
  const vis = visibilityWhere(o.mode, o.actor);
  const typeW = o.types?.length ? sql`and entity_type in (${sql.join(o.types.map((t) => sql`${t}`), sql`, `)})` : sql``;
  const tsq = ts.length ? ts.map((t) => `${t.replace(/[^\p{L}\p{N}]/gu, "")}:*`).join(" | ") : null;
  const limit = Math.min(o.limit ?? 60, 200);
  const urlCol = o.mode === "public" || !o.actor ? sql`public_url` : sql`case when ${internalOk(o.actor)} then url else public_url end`;
  const kw = (await db.execute(sql`
    select entity_type, entity_id, chunk, title, sub, body, mda_id, area_path, thumb_key, ${urlCol} as href,
      (${tsq ? sql`ts_rank_cd(tsv, to_tsquery('simple', unaccent(${tsq})), 32)` : sql`0`} + 0.6 * greatest(similarity(title, ${raw}), word_similarity(${raw}, title))
        + case when lower(title) like ${"%" + raw.toLowerCase() + "%"} then 0.5 else 0 end) as score
    from search_docs
    where ${vis} ${typeW}
      and (${tsq ? sql`tsv @@ to_tsquery('simple', unaccent(${tsq})) or` : sql``} similarity(title, ${raw}) > 0.25 or word_similarity(${raw}, title) > 0.55 or lower(title) like ${"%" + raw.toLowerCase() + "%"})
    order by score desc limit ${limit}`)) as unknown as Row[];
  let rows = kw;
  try {
  if (await embedAvailable()) {
    const v = await embedText(raw, { entityType: "search" });
    if (v) {
      const vec = (await db.execute(sql`
        select entity_type, entity_id, chunk, title, sub, body, mda_id, area_path, thumb_key, ${urlCol} as href, 1 - (embedding <=> ${`[${v.join(",")}]`}::vector) as score
        from search_docs where embedding is not null and ${vis} ${typeW} order by embedding <=> ${`[${v.join(",")}]`}::vector limit 40`)) as unknown as Row[];
      rows = rrf(kw, vec.filter((r) => Number(r.score) > 0.3));
    }
  }
  } catch (e) {
    // Semantic search is optional: no AI key, no embeddings or no pgvector -> keyword results only.
    console.warn("[search] semantic search skipped:", (e as Error).message);
    rows = kw;
  }
  // One hit per entity (best chunk).
  const seen = new Set<string>(), out: Hit[] = [];
  for (const r of rows) {
    const k = `${r.entity_type}:${r.entity_id}`;
    if (seen.has(k) || !r.href) continue;
    seen.add(k);
    out.push({ entityType: r.entity_type, entityId: r.entity_id, chunk: r.chunk, title: r.title, sub: r.sub, href: r.href, thumb: r.thumb_key ? `/api/media/${r.thumb_key}` : null, score: Number(r.score), snippet: snippet(r.body, ts), body: r.body, mdaId: r.mda_id, areaPath: r.area_path });
  }
  return out;
}

// Staff whose scope covers the doc get the staff URL; otherwise the public one.
function internalOk(actor: Actor | null): SQL {
  if (!actor) return sql`false`;
  const sc = scopeOf(actor);
  const parts: SQL[] = [];
  if (sc.mdaId) parts.push(sql`(mda_id = ${sc.mdaId} or mda_id is null)`);
  if (sc.areaPath) parts.push(sql`(area_path like ${sc.areaPath + "%"} or area_path is null)`);
  if (!can(actor, "ingest.upload")) parts.push(sql`not restricted`);
  return parts.length ? sql.join(parts, sql` and `) : sql`true`;
}

type Row = { entity_type: string; entity_id: string; chunk: number; title: string; sub: string; body: string; mda_id: string | null; area_path: string | null; thumb_key: string | null; href: string; score: number | string };

function rrf(a: Row[], b: Row[], k = 60): Row[] {
  const m = new Map<string, { r: Row; s: number }>();
  const add = (list: Row[]) => list.forEach((r, i) => { const key = `${r.entity_type}:${r.entity_id}:${r.chunk}`; const e = m.get(key) ?? { r, s: 0 }; e.s += 1 / (k + i + 1); m.set(key, e); });
  add(a); add(b);
  return [...m.values()].sort((x, y) => y.s - x.s).map((x) => ({ ...x.r, score: x.s }));
}

function snippet(body: string, ts: string[]) {
  if (!body) return "";
  const low = body.toLowerCase();
  const i = ts.map((t) => low.indexOf(t)).filter((x) => x >= 0).sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, i - 60);
  return (start ? "…" : "") + body.slice(start, start + 180).trim() + (body.length > start + 180 ? "…" : "");
}
