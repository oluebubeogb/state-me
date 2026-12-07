/**
 * Drill-down engine (pure). Every figure in the app is a measure + a set of filters; clicking it opens
 * /explore/<measure>?<filters>&by=<dimension>, which groups the same facts one level down. Because every
 * view aggregates the same fact rows with the same filters, children always add up to their parent.
 */
export type Dim = "fy" | "sector" | "mda" | "programme" | "area" | "econ" | "quarter" | "status" | "rag" | "category" | "goal" | "indicator" | "period";
export const DIMS: Dim[] = ["fy", "sector", "mda", "programme", "goal", "indicator", "area", "econ", "quarter", "period", "status", "rag", "category"];
export type Filters = Partial<Record<Dim, string>>;
export type By = Dim | "record";

export const NONE = "__none";
/** Area filter "=<id>" means "located exactly at this area" (not in a sub-area). */
export const EXACT = "=";

export interface Fact {
  recordId: string;
  recordLabel: string;
  recordHref: string | null;
  value: number;
  dims: Partial<Record<Dim, string | null>>;
  areaPath: string | null;
}

export interface Group { key: string; label: string; value: number; count: number; href?: string | null }

export interface DrillContext {
  label: (dim: Dim, key: string) => string;
  /** Path of an area id ("/a/b/"), or null when unknown. */
  areaPath: (id: string) => string | null;
  /** Ancestors of an area id from the top level down, including itself. */
  areaChain: (id: string) => { id: string; name: string }[];
}

export function parseFilters(sp: Record<string, string | string[] | undefined> | URLSearchParams): Filters {
  const get = (k: string) => (sp instanceof URLSearchParams ? sp.get(k) ?? undefined : Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined));
  const f: Filters = {};
  for (const d of DIMS) { const v = get(d); if (v) f[d] = v; }
  return f;
}

export function toQuery(f: Filters, extra: Record<string, string | undefined> = {}) {
  const q = new URLSearchParams();
  for (const d of DIMS) if (f[d]) q.set(d, f[d]!);
  for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export const withFilter = (f: Filters, dim: Dim, value: string): Filters => ({ ...f, [dim]: value });
export const without = (f: Filters, ...dims: Dim[]): Filters => { const n = { ...f }; for (const d of dims) delete n[d]; return n; };

function areaMatch(fact: Fact, value: string, ctx: DrillContext) {
  if (value === NONE) return fact.areaPath == null;
  if (value.startsWith(EXACT)) { const p = ctx.areaPath(value.slice(1)); return !!p && fact.areaPath === p; }
  const p = ctx.areaPath(value);
  return !!p && !!fact.areaPath && fact.areaPath.startsWith(p);
}

export function applyFilters(facts: Fact[], f: Filters, ctx: DrillContext) {
  return facts.filter((x) => {
    for (const d of DIMS) {
      const v = f[d];
      if (!v) continue;
      if (d === "area") { if (!areaMatch(x, v, ctx)) return false; continue; }
      const fv = x.dims[d] ?? null;
      if (v === NONE ? fv != null : fv !== v) return false;
    }
    return true;
  });
}

export const total = (facts: Fact[]) => round(facts.reduce((s, x) => s + x.value, 0));
const round = (n: number) => Math.round(n * 100) / 100;

/** Group (already filtered) facts by a dimension. For "area" it groups one level below the current area filter. */
export function groupBy(facts: Fact[], by: By, f: Filters, ctx: DrillContext): Group[] {
  const m = new Map<string, Group>();
  const add = (key: string, label: string, x: Fact, href: string | null = null) => {
    const g = m.get(key) ?? { key, label, value: 0, count: 0, href };
    g.value += x.value; g.count += 1; m.set(key, g);
  };
  const cur = f.area && !f.area.startsWith(EXACT) && f.area !== NONE ? f.area : null;
  const curPath = cur ? ctx.areaPath(cur) ?? "/" : "/";
  for (const x of facts) {
    if (by === "record") { add(x.recordId, x.recordLabel, x, x.recordHref); continue; }
    if (by === "area") {
      if (!x.areaPath) { add(NONE, ctx.label("area", NONE), x); continue; }
      if (cur && x.areaPath === curPath) { add(EXACT + cur, `${ctx.label("area", cur)} (whole area)`, x); continue; }
      const rest = x.areaPath.slice(curPath.length).split("/").filter(Boolean);
      const child = rest[0];
      if (!child) { add(NONE, ctx.label("area", NONE), x); continue; }
      add(child, ctx.label("area", child), x);
      continue;
    }
    const k = x.dims[by] ?? NONE;
    add(k, ctx.label(by, k), x);
  }
  return [...m.values()].map((g) => ({ ...g, value: round(g.value) })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

/** Can a group of this dimension be drilled further, i.e. is it a filter value rather than a record? */
export const filterFor = (by: By, key: string): [Dim, string] | null => (by === "record" ? null : [by, key]);

export interface Crumb { label: string; filters: Filters }

/** Breadcrumbs in a fixed order so the same filters always produce the same trail. */
export function breadcrumbs(f: Filters, ctx: DrillContext, rootLabel: string): Crumb[] {
  const out: Crumb[] = [{ label: rootLabel, filters: {} }];
  const acc: Filters = {};
  for (const d of DIMS) {
    const v = f[d];
    if (!v) continue;
    if (d === "area" && v !== NONE) {
      const id = v.startsWith(EXACT) ? v.slice(1) : v;
      for (const a of ctx.areaChain(id)) { acc.area = a.id; out.push({ label: a.name, filters: { ...acc } }); }
      if (v.startsWith(EXACT)) { acc.area = v; out.push({ label: "whole area only", filters: { ...acc } }); }
      continue;
    }
    acc[d] = v;
    out.push({ label: ctx.label(d, v), filters: { ...acc } });
  }
  return out;
}

/** Default next dimension along a measure's drill path. */
export function nextBy(path: By[], f: Filters, areaDepthLeft: boolean): By {
  for (const d of path) {
    if (d === "record") return d;
    if (d === "area") { if (!f.area || (areaDepthLeft && !f.area.startsWith(EXACT) && f.area !== NONE)) return d; continue; }
    if (!f[d]) return d;
  }
  return "record";
}
