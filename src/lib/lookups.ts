/** Small reference tables loaded once per request: names for ids, area paths and chains. */
import { cache } from "react";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { NONE, EXACT, type DrillContext, type Dim } from "./drill";
import type { AppSettings } from "./settings";
import { levelLabel } from "./profile";

export interface Lookups {
  mdas: (typeof schema.mdas.$inferSelect)[];
  sectors: (typeof schema.sectors.$inferSelect)[];
  areas: (typeof schema.areas.$inferSelect)[];
  programmes: (typeof schema.programmes.$inferSelect)[];
  econ: (typeof schema.econClasses.$inferSelect)[];
  fys: (typeof schema.fiscalYears.$inferSelect)[];
  goals: { id: string; code: string; title: string }[];
  indicators: { id: string; code: string; name: string }[];
  byId: Map<string, { name: string; kind: string }>;
  areaById: Map<string, typeof schema.areas.$inferSelect>;
}

async function load(): Promise<Lookups> {
  const [mdas, sectors, areas, programmes, econ, fys, nodes, inds] = await Promise.all([
    db.select().from(schema.mdas).orderBy(asc(schema.mdas.name)),
    db.select().from(schema.sectors).orderBy(asc(schema.sectors.sortOrder), asc(schema.sectors.name)),
    db.select().from(schema.areas).orderBy(asc(schema.areas.level), asc(schema.areas.name)),
    db.select().from(schema.programmes).orderBy(asc(schema.programmes.code)),
    db.select().from(schema.econClasses).orderBy(asc(schema.econClasses.code)),
    db.select().from(schema.fiscalYears).orderBy(asc(schema.fiscalYears.startDate)),
    db.select({ id: schema.resultNodes.id, code: schema.resultNodes.code, title: schema.resultNodes.title, level: schema.resultNodes.level }).from(schema.resultNodes).orderBy(asc(schema.resultNodes.code)),
    db.select({ id: schema.indicators.id, code: schema.indicators.code, name: schema.indicators.name }).from(schema.indicators).orderBy(asc(schema.indicators.code)),
  ]);
  const byId = new Map<string, { name: string; kind: string }>();
  mdas.forEach((m) => byId.set(m.id, { name: m.shortName || m.name, kind: "mda" }));
  sectors.forEach((s) => byId.set(s.id, { name: s.name, kind: "sector" }));
  areas.forEach((a) => byId.set(a.id, { name: a.name, kind: "area" }));
  programmes.forEach((p) => byId.set(p.id, { name: `${p.code} ${p.name}`, kind: "programme" }));
  econ.forEach((e) => byId.set(e.id, { name: e.name, kind: "econ" }));
  fys.forEach((f) => byId.set(f.id, { name: f.label, kind: "fy" }));
  nodes.forEach((n) => byId.set(n.id, { name: `${n.code} ${n.title}`, kind: "goal" }));
  inds.forEach((n) => byId.set(n.id, { name: `${n.code} ${n.name}`, kind: "indicator" }));
  return { mdas, sectors, areas, programmes, econ, fys, goals: nodes.filter((n) => n.level === "goal"), indicators: inds, byId, areaById: new Map(areas.map((a) => [a.id, a])) };
}
export const getLookups = cache(load);
export const loadLookups = load;

const STATUS_LABELS: Record<string, string> = {
  planned: "Planned", ongoing: "Ongoing", completed: "Completed", suspended: "Suspended", abandoned: "Abandoned",
  green: "On track (green)", amber: "Slipping (amber)", red: "Off track (red)", grey: "Not yet rated",
  on_track: "On track", at_risk: "At risk", off_track: "Off track", no_data: "No data",
  new: "New", triaged: "Triaged", assigned: "Assigned", in_progress: "In progress", resolved: "Resolved", closed: "Closed", rejected: "Rejected",
};

export function drillContext(lk: Lookups, s: AppSettings): DrillContext {
  return {
    label: (dim: Dim, key: string) => {
      if (key === NONE) return dim === "area" ? "Statewide / not located" : "Not assigned";
      if (dim === "quarter") return `Q${key}`;
      if (dim === "status" || dim === "rag") return STATUS_LABELS[key] ?? key;
      if (dim === "category" || dim === "period") return key;
      if (key.startsWith(EXACT)) return lk.byId.get(key.slice(1))?.name ?? key;
      return lk.byId.get(key)?.name ?? key;
    },
    areaPath: (id) => lk.areaById.get(id)?.path ?? null,
    areaChain: (id) => {
      const a = lk.areaById.get(id);
      if (!a) return [];
      return a.path.split("/").filter(Boolean).map((x) => lk.areaById.get(x)).filter(Boolean).map((x) => ({ id: x!.id, name: `${x!.name} (${levelLabel(s.areaLevels, x!.level)})` }));
    },
  };
}
