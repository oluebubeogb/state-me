/** Map points + per-top-level-area bubbles from the same project rows the drill-down uses. */
import { projectRows } from "./explore";
import { projectRag } from "./budget-math";
import { applyFilters, toQuery, type Filters, type Fact } from "./drill";
import { drillContext, type Lookups } from "./lookups";
import type { AppSettings } from "./settings";
import { scopeOf, type Actor } from "./rbac";
import { RAG_COLORS } from "./rag-colors";
import { projectCovers } from "./media-access";

export async function mapData(f: Filters, s: AppSettings, lk: Lookups, opts: { publicOnly: boolean; actor?: Actor | null; base: string; projectBase: string }) {
  let ps = await projectRows({ publicOnly: opts.publicOnly });
  if (opts.actor && !opts.publicOnly) { const sc = scopeOf(opts.actor); ps = ps.filter((p) => (!sc.mdaId || p.mda === sc.mdaId) && (!sc.areaPath || (p.areaPath ?? "").startsWith(sc.areaPath))); }
  const facts: (Fact & { p: (typeof ps)[number] })[] = ps.map((p) => ({ p, recordId: p.id, recordLabel: p.title, recordHref: null, value: 1, areaPath: p.areaPath, dims: { fy: p.fy, sector: p.sector, mda: p.mda, status: p.status, rag: projectRag(p, s.rules) } }));
  const kept = applyFilters(facts, f, drillContext(lk, s)) as typeof facts;
  const points = kept.filter((x) => x.p.lat != null && x.p.lng != null).map((x) => ({ id: x.p.id, lat: x.p.lat!, lng: x.p.lng!, title: `${x.p.code} · ${x.p.title}`, sub: `${x.p.status} · ${Math.round(x.p.physicalProgress)}% built · ${({ green: "on track", amber: "at risk", red: "behind schedule", grey: "not rated" } as Record<string, string>)[x.dims.rag as string]}`, color: RAG_COLORS[x.dims.rag as keyof typeof RAG_COLORS], href: `${opts.projectBase}/${x.p.id}`, thumb: null as string | null }));
  // Photo pins: the latest approved site-visit photo (public copy for the public map).
  const covers = await projectCovers(points.map((p) => p.id), opts.publicOnly);
  for (const p of points) p.thumb = covers.get(p.id) ?? null;
  const byTop = new Map<string, number>();
  for (const x of kept) { const t = x.p.areaPath?.split("/").filter(Boolean)[0]; if (t) byTop.set(t, (byTop.get(t) ?? 0) + 1); }
  const bubbles = [...byTop.entries()].map(([id, count]) => { const a = lk.areaById.get(id)!; return { id, lat: a.lat ?? 0, lng: a.lng ?? 0, label: a.name, count, href: `${opts.base}/projects.count${toQuery({ ...f, area: id })}` }; }).filter((b) => b.lat || b.lng);
  return { points, bubbles, count: kept.length };
}
