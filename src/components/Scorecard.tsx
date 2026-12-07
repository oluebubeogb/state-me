import { pageCtx } from "@/lib/page";
import { scorecards } from "@/lib/scorecard";
import { toQuery, type Filters } from "@/lib/drill";
import { pct, num } from "@/lib/format";
import { DrillNum } from "./ui";

/** MDA scorecard table; every cell links to its drill-down. */
export default async function Scorecard({ base = "/explore", publicMode = false, fy, mdaHref }: { base?: string; publicMode?: boolean; fy?: string; mdaHref: (id: string) => string }) {
  const { s, lk, v, money } = await pageCtx();
  const rows = await scorecards(s, lk, publicMode ? { publicOnly: true, base: "public" } : { publicOnly: false, base: "internal", actor: v?.actor }, fy);
  const q = (m: string, f: Record<string, string | undefined>) => { const { by, ...rest } = f; return `${base}/${m}${toQuery(rest as Filters, { by })}`; };
  const tone = (n: number | null) => (n == null ? "text-slate-400" : n >= 70 ? "text-emerald-700" : n >= 50 ? "text-amber-700" : "text-red-700");
  const sum = (k: keyof (typeof rows)[number]) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead><tr><th>MDA</th><th className="r">Score</th><th className="r">Working budget</th><th className="r">Spent</th><th className="r">Performance</th><th className="r">Projects</th><th className="r">On track</th><th className="r">Off track</th><th className="r">Indicators</th><th className="r">On track</th><th className="r">Citizen reports</th><th className="r">Open</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.mdaId}>
              <td><a href={mdaHref(r.mdaId)} className="drill">{r.name}</a></td>
              <td className={`r text-lg font-bold ${tone(r.score)}`}>{r.score ?? "–"}</td>
              <td className="r"><DrillNum href={q("budget.revised", { fy, mda: r.mdaId })}>{money(r.budget)}</DrillNum></td>
              <td className="r"><DrillNum href={q("budget.spent", { fy, mda: r.mdaId })}>{money(r.spent)}</DrillNum></td>
              <td className="r"><DrillNum href={q("budget.spent", { fy, mda: r.mdaId, by: "programme" })}>{pct(r.budgetPerf)}</DrillNum></td>
              <td className="r"><DrillNum href={q("projects.count", { fy, mda: r.mdaId })}>{num(r.projects)}</DrillNum></td>
              <td className="r"><DrillNum href={q("projects.count", { fy, mda: r.mdaId, rag: "green" })}>{num(r.projGreen)}</DrillNum></td>
              <td className="r"><DrillNum href={q("projects.count", { fy, mda: r.mdaId, rag: "red" })}>{num(r.projRed)}</DrillNum></td>
              <td className="r"><DrillNum href={q("indicators.count", { mda: r.mdaId })}>{num(r.indicators)}</DrillNum></td>
              <td className="r"><DrillNum href={q("indicators.count", { mda: r.mdaId, status: "on_track" })}>{num(r.indOnTrack)}</DrillNum></td>
              <td className="r"><DrillNum href={q("reports.count", { mda: r.mdaId })}>{num(r.reports)}</DrillNum></td>
              <td className="r">{num(r.reportsOpen)}</td>
            </tr>
          ))}
          <tr className="font-semibold"><td>All MDAs</td><td /><td className="r"><DrillNum href={q("budget.revised", { fy })}>{money(sum("budget"))}</DrillNum></td><td className="r"><DrillNum href={q("budget.spent", { fy })}>{money(sum("spent"))}</DrillNum></td><td className="r">{pct(sum("budget") ? (sum("spent") / sum("budget")) * 100 : null)}</td><td className="r"><DrillNum href={q("projects.count", { fy })}>{num(sum("projects"))}</DrillNum></td><td className="r"><DrillNum href={q("projects.count", { fy, rag: "green" })}>{num(sum("projGreen"))}</DrillNum></td><td className="r"><DrillNum href={q("projects.count", { fy, rag: "red" })}>{num(sum("projRed"))}</DrillNum></td><td className="r"><DrillNum href={q("indicators.count", {})}>{num(sum("indicators"))}</DrillNum></td><td className="r"><DrillNum href={q("indicators.count", { status: "on_track" })}>{num(sum("indOnTrack"))}</DrillNum></td><td className="r"><DrillNum href={q("reports.count", {})}>{num(sum("reports"))}</DrillNum></td><td className="r">{num(sum("reportsOpen"))}</td></tr>
        </tbody>
      </table>
      <p className="mt-2 text-xs muted">Score = average of budget performance (capped at 100%), share of projects on track, share of indicators on track and share of citizen reports closed. Rows add up to the “All MDAs” totals; items without an MDA appear only in the totals.</p>
    </div>
  );
}
