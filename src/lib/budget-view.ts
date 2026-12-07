/** Budget performance table: four measures broken down by the same dimension and merged by key. */
import { explore, type FactOpts } from "./explore";
import { performance, type Performance } from "./budget-math";
import type { By, Filters } from "./drill";
import type { AppSettings } from "./settings";
import type { Lookups } from "./lookups";

export interface BudgetRow { key: string; label: string; p: Performance }

export async function budgetTable(f: Filters, by: By, s: AppSettings, lk: Lookups, o: FactOpts) {
  const noQ = { ...f }; delete noQ.quarter;
  const [a, r, rel, sp] = await Promise.all([
    explore("budget.appropriation", noQ, s, lk, o, by), explore("budget.revised", noQ, s, lk, o, by),
    explore("budget.released", f, s, lk, o, by), explore("budget.spent", f, s, lk, o, by),
  ]);
  const keys = new Map<string, string>();
  for (const b of [r, a, rel, sp]) b.groups.forEach((g) => keys.set(g.key, g.label));
  const val = (b: typeof a, k: string) => b.groups.find((g) => g.key === k)?.value ?? 0;
  const rows: BudgetRow[] = [...keys.entries()].map(([key, label]) => ({ key, label, p: performance({ appropriation: val(a, key), revised: val(r, key), released: val(rel, key), spent: val(sp, key) }) }))
    .sort((x, y) => y.p.budget - x.p.budget);
  const total = performance({ appropriation: a.total, revised: r.total, released: rel.total, spent: sp.total });
  return { rows, total, by: r.by };
}
