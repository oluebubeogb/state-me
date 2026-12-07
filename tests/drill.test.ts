import { describe, it, expect } from "vitest";
import { applyFilters, groupBy, total, breadcrumbs, nextBy, parseFilters, toQuery, NONE, EXACT, type Fact, type DrillContext, type By } from "@/lib/drill";
import { explore, measureTotal, MEASURES, type MeasureKey, type FactOpts } from "@/lib/explore";
import { scorecards } from "@/lib/scorecard";
import { loadSettings } from "@/lib/settings";
import { loadLookups } from "@/lib/lookups";
import { actorOf } from "./helpers";

/* ---------- pure engine ---------- */
const areas: Record<string, { name: string; path: string; parent?: string }> = {
  A: { name: "Area A", path: "/A/" }, A1: { name: "Ward A1", path: "/A/A1/", parent: "A" }, A2: { name: "Ward A2", path: "/A/A2/", parent: "A" }, B: { name: "Area B", path: "/B/" },
};
const ctx: DrillContext = {
  label: (d, k) => (k === NONE ? "Unassigned" : areas[k]?.name ?? `${d}:${k}`),
  areaPath: (id) => areas[id]?.path ?? null,
  areaChain: (id) => { const out = []; let a: string | undefined = id; while (a) { out.unshift({ id: a, name: areas[a].name }); a = areas[a].parent; } return out; },
};
const F = (id: string, value: number, path: string | null, dims: Fact["dims"] = {}): Fact => ({ recordId: id, recordLabel: id, recordHref: `/r/${id}`, value, areaPath: path, dims });
const facts = [F("1", 10, "/A/A1/", { mda: "m1" }), F("2", 5.5, "/A/A2/", { mda: "m2" }), F("3", 2, "/A/", { mda: "m1" }), F("4", 7, "/B/", { mda: null }), F("5", 1.25, null, { mda: "m1" })];

describe("drill engine", () => {
  it("every grouping adds up to the parent total", () => {
    const t = total(facts);
    for (const by of ["mda", "area", "record"] as By[]) expect(total(groupBy(facts, by, {}, ctx).map((g) => F(g.key, g.value, null)))).toBe(t);
  });
  it("area grouping goes one level down, keeps 'whole area' and unassigned rows", () => {
    const top = groupBy(facts, "area", {}, ctx);
    expect(Object.fromEntries(top.map((g) => [g.key, g.value]))).toEqual({ A: 17.5, B: 7, [NONE]: 1.25 });
    const inA = applyFilters(facts, { area: "A" }, ctx);
    const g = groupBy(inA, "area", { area: "A" }, ctx);
    expect(Object.fromEntries(g.map((x) => [x.key, x.value]))).toEqual({ A1: 10, A2: 5.5, [EXACT + "A"]: 2 });
    expect(applyFilters(facts, { area: EXACT + "A" }, ctx).map((f) => f.recordId)).toEqual(["3"]);
    expect(applyFilters(facts, { area: NONE }, ctx).map((f) => f.recordId)).toEqual(["5"]);
    expect(applyFilters(facts, { mda: NONE }, ctx).map((f) => f.recordId)).toEqual(["4"]);
  });
  it("filters round-trip through the URL and produce breadcrumbs", () => {
    const f = parseFilters(new URLSearchParams(toQuery({ mda: "m1", area: "A1" }).slice(1)));
    expect(f).toEqual({ mda: "m1", area: "A1" });
    expect(breadcrumbs(f, ctx, "All").map((c) => c.label)).toEqual(["All", "mda:m1", "Area A", "Ward A1"]);
    expect(nextBy(["sector", "mda", "record"], { sector: "s" }, true)).toBe("mda");
    expect(nextBy(["area", "record"], { area: "A1" }, false)).toBe("record");
  });
});

/* ---------- reconciliation against the database ---------- */
const MEASURE_KEYS = Object.keys(MEASURES) as MeasureKey[];

async function reconcile(o: FactOpts) {
  const s = await loadSettings(); const lk = await loadLookups();
  for (const m of MEASURE_KEYS) {
    const total0 = await measureTotal(m, {}, s, lk, o);
    for (const by of MEASURES[m].dims as By[]) {
      const b = await explore(m, {}, s, lk, o, by);
      expect(b.total, `${m} total`).toBeCloseTo(total0, 2);
      const sum = b.groups.reduce((a, g) => a + g.value, 0);
      expect(sum, `${m} by ${by}`).toBeCloseTo(total0, 2);
      // Second level: each group's own breakdown adds up to the group.
      for (const g of b.groups.slice(0, 4)) {
        const f = { [by]: g.key };
        const sub = await explore(m, f, s, lk, o);
        expect(sub.total, `${m} ${by}=${g.key}`).toBeCloseTo(g.value, 2);
        expect(sub.groups.reduce((a, x) => a + x.value, 0), `${m} ${by}=${g.key} -> ${sub.by}`).toBeCloseTo(g.value, 2);
      }
    }
  }
}

describe("drill-down reconciliation (database)", () => {
  it("internal: every breakdown of every measure adds up, two levels deep", async () => { await reconcile({ publicOnly: false, base: "internal", actor: await actorOf("me.director") }); }, 120000);
  it("public: same for published data", async () => { await reconcile({ publicOnly: true, base: "public" }); }, 120000);
  it("area drill-down to the lowest level still reconciles", async () => {
    const s = await loadSettings(); const lk = await loadLookups(); const o: FactOpts = { publicOnly: false, base: "internal" };
    const top = await explore("projects.contract", {}, s, lk, o, "area");
    const a = top.groups.find((g) => !g.key.startsWith(EXACT) && g.key !== NONE)!;
    const lvl2 = await explore("projects.contract", { area: a.key }, s, lk, o, "area");
    expect(lvl2.groups.reduce((x, g) => x + g.value, 0)).toBeCloseTo(a.value, 2);
  });
  it("public totals never exceed internal totals and exclude drafts", async () => {
    const s = await loadSettings(); const lk = await loadLookups();
    for (const m of MEASURE_KEYS) {
      const pub = await measureTotal(m, {}, s, lk, { publicOnly: true, base: "public" });
      const int = await measureTotal(m, {}, s, lk, { publicOnly: false, base: "internal" });
      expect(pub, m).toBeLessThanOrEqual(int + 0.001);
    }
    const pubRecords = await explore("projects.count", {}, s, lk, { publicOnly: true, base: "public" }, "record");
    expect(pubRecords.groups.every((g) => g.href?.startsWith("/open-data/projects/"))).toBe(true);
  });
  it("scorecard cells equal the drill-down totals they link to", async () => {
    const s = await loadSettings(); const lk = await loadLookups(); const o: FactOpts = { publicOnly: false, base: "internal" };
    const fy = lk.fys.find((y) => y.isCurrent)!.id;
    const rows = await scorecards(s, lk, o, fy);
    for (const r of rows.slice(0, 5)) {
      expect(r.budget).toBeCloseTo(await measureTotal("budget.revised", { fy, mda: r.mdaId }, s, lk, o), 2);
      expect(r.projects).toBe(await measureTotal("projects.count", { fy, mda: r.mdaId }, s, lk, o));
      expect(r.projGreen).toBe(await measureTotal("projects.count", { fy, mda: r.mdaId, rag: "green" }, s, lk, o));
    }
    expect(rows.reduce((a, r) => a + r.spent, 0)).toBeCloseTo(await measureTotal("budget.spent", { fy }, s, lk, o), 2);
  });
});
