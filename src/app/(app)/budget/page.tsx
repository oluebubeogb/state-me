import Link from "next/link";
import FilterBar from "@/components/FilterBar";
import Breadcrumbs from "@/components/Breadcrumbs";
import { Card, PageHeader, DrillNum } from "@/components/ui";
import { Columns } from "@/components/charts";
import { pageCtx, one, type Sp } from "@/lib/page";
import { budgetTable } from "@/lib/budget-view";
import { breadcrumbs, parseFilters, toQuery, withFilter, type By, type Dim } from "@/lib/drill";
import { explore } from "@/lib/explore";
import { expectedByQuarter, fiscalQuarter, quarterlySeries } from "@/lib/budget-math";
import { pct } from "@/lib/format";
import { can } from "@/lib/rbac";
import { ChartColumn, ChartLine, Wallet } from "lucide-react";

export const metadata = { title: "Budget performance" };
const BYS: [By, string][] = [["mda", "MDA"], ["sector", "Sector"], ["programme", "Programme"], ["econ", "Economic class"], ["area", "Area"], ["record", "Budget lines"]];

export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const { s, lk, v, ctx, money } = await pageCtx();
  const f = parseFilters(sp);
  if (!("fy" in sp)) { const cur = lk.fys.find((y) => y.isCurrent); if (cur) f.fy = cur.id; }
  const by = (one(sp.by) || "mda") as By;
  const o = { publicOnly: false, base: "internal" as const, actor: v!.actor };
  const t = await budgetTable(f, by, s, lk, o);
  const [relQ, spQ] = await Promise.all([explore("budget.released", { ...f, quarter: undefined }, s, lk, o, "quarter"), explore("budget.spent", { ...f, quarter: undefined }, s, lk, o, "quarter")]);
  const qs = (b: typeof relQ) => quarterlySeries(b.groups.map((g) => ({ quarter: Number(g.key), amount: g.value })));
  const rq = qs(relQ), sq = qs(spQ);
  const curQ = fiscalQuarter(new Date(), s.profile.fiscalYearStartMonth);
  const E = (m: string, x = f) => `/explore/${m}${toQuery(x)}`;
  const cell = (m: string, key: string) => (by === "record" ? `/budget/lines/${key}` : E(m, withFilter(f, by as Dim, key)));
  const levelName = s.areaLevels[0]?.label ?? "Area";
  return (
    <div>
      <PageHeader icon={Wallet} title="Budget performance" crumbs={<Breadcrumbs crumbs={breadcrumbs(f, ctx, `${s.profile.name} budget`)} base="/budget" />}
        subtitle="Appropriation, working budget (revised where approved), releases and expenditure. Performance = spent ÷ working budget."
        actions={can(v?.actor, "budget.edit") ? <Link href="/budget/import" className="btn-primary btn-sm">Import CSV / Excel</Link> : undefined} />
      <FilterBar f={f} action="/budget" show={["fy", "sector", "mda", "area"]} />
      <div className="mb-3 flex flex-wrap gap-1.5 text-sm"><span className="py-1 muted">View by:</span>{BYS.map(([b, l]) => <Link key={b} href={`/budget${toQuery(f, { by: b })}`} className={`rounded-md px-2.5 py-1 no-underline ${b === by ? "bg-brand text-white" : "bg-white ring-1 ring-slate-200 text-slate-700"}`}>{b === "area" ? levelName : l}</Link>)}</div>
      <Card className="mb-4 overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>{BYS.find((x) => x[0] === by)?.[1]}</th><th className="r">Appropriation</th><th className="r">Working budget</th><th className="r">Released</th><th className="r">Release %</th><th className="r">Spent</th><th className="r">Performance</th><th className="r">Variance</th></tr></thead>
          <tbody>
            {t.rows.map((r) => (
              <tr key={r.key}>
                <td>{by === "record" ? <Link className="drill" href={`/budget/lines/${r.key}`}>{r.label}</Link> : <Link className="drill" href={`/budget${toQuery(withFilter(f, by as Dim, r.key), { by: by === "mda" ? "programme" : by === "sector" ? "mda" : by === "programme" ? "record" : by === "area" ? "area" : "mda" })}`}>{r.label}</Link>}</td>
                <td className="r"><DrillNum href={cell("budget.appropriation", r.key)}>{money(r.p.appropriation)}</DrillNum></td>
                <td className="r"><DrillNum href={cell("budget.revised", r.key)}>{money(r.p.budget)}</DrillNum></td>
                <td className="r"><DrillNum href={cell("budget.released", r.key)}>{money(r.p.released)}</DrillNum></td>
                <td className="r">{pct(r.p.releaseRate)}</td>
                <td className="r"><DrillNum href={cell("budget.spent", r.key)}>{money(r.p.spent)}</DrillNum></td>
                <td className="r"><span className={(r.p.performance ?? 0) >= 60 ? "text-emerald-700" : (r.p.performance ?? 0) >= 40 ? "text-amber-700" : "text-red-700"}>{pct(r.p.performance, 1)}</span></td>
                <td className="r">{money(r.p.variance)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td>Total</td><td className="r"><DrillNum href={E("budget.appropriation")}>{money(t.total.appropriation)}</DrillNum></td><td className="r"><DrillNum href={E("budget.revised")}>{money(t.total.budget)}</DrillNum></td><td className="r"><DrillNum href={E("budget.released")}>{money(t.total.released)}</DrillNum></td><td className="r">{pct(t.total.releaseRate)}</td><td className="r"><DrillNum href={E("budget.spent")}>{money(t.total.spent)}</DrillNum></td><td className="r">{pct(t.total.performance, 1)}</td><td className="r">{money(t.total.variance)}</td></tr></tfoot>
        </table>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card icon={ChartColumn} tone="accent" title="Quarterly releases and spending">
          <Columns format={money} series={[{ name: "Released", color: "var(--brand)" }, { name: "Spent", color: "var(--accent)" }]} groups={[1, 2, 3, 4].map((q) => ({ label: `Q${q}`, values: [{ value: rq.quarterly[q - 1], href: E("budget.released", { ...f, quarter: String(q) }) }, { value: sq.quarterly[q - 1], href: E("budget.spent", { ...f, quarter: String(q) }) }] }))} />
        </Card>
        <Card icon={ChartLine} tone="sky" title="Cumulative against straight-line pace" className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Quarter</th><th className="r">Released (cum.)</th><th className="r">Spent (cum.)</th><th className="r">Spent % of budget</th><th className="r">Pace</th></tr></thead>
            <tbody>{[1, 2, 3, 4].map((q) => { const perfQ = t.total.budget ? (sq.cumulative[q - 1] / t.total.budget) * 100 : 0; return (
              <tr key={q} className={q > curQ ? "opacity-50" : ""}><td><Link className="drill" href={E("budget.spent", { ...f, quarter: String(q) })}>Q{q}</Link></td><td className="r">{money(rq.cumulative[q - 1])}</td><td className="r">{money(sq.cumulative[q - 1])}</td><td className="r">{pct(perfQ, 1)}</td><td className="r">{pct(expectedByQuarter(q))}</td></tr>); })}</tbody>
          </table>
          <p className="mt-2 text-xs muted">Pace assumes even spending through the fiscal year (starting month {s.profile.fiscalYearStartMonth}).</p>
        </Card>
      </div>
    </div>
  );
}
