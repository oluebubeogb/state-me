import Link from "next/link";
import { breadcrumbs, toQuery, withFilter, without, EXACT, NONE, type By, type Dim } from "@/lib/drill";
import { MEASURES, type Breakdown, type MeasureKey } from "@/lib/explore";
import { pageCtx } from "@/lib/page";
import { levelLabel } from "@/lib/profile";
import { BarList } from "./charts";
import Breadcrumbs from "./Breadcrumbs";
import { Card, PageHeader } from "./ui";
import { ChartColumn, Table } from "lucide-react";

const DIM_LABEL: Partial<Record<By, string>> = { fy: "Fiscal year", sector: "Sector", mda: "MDA", programme: "Programme", econ: "Economic class", quarter: "Quarter", status: "Status", rag: "RAG", category: "Category", goal: "Plan goal", record: "Records" };

/** Shared drill-down page body (internal /explore and public /open-data/explore). */
export default async function ExploreView({ b, base, isPublic }: { b: Breakdown; base: string; isPublic: boolean }) {
  const { s, lk, ctx, fmtFor } = await pageCtx();
  const fmt = fmtFor(b.measure);
  const f = b.filters;
  const mPath = `${base}/${b.measure.key}`;
  const areaLevel = f.area && !f.area.startsWith(EXACT) && f.area !== NONE ? (lk.areaById.get(f.area)?.level ?? -1) + 1 : 0;
  const areaHasDepth = areaLevel < s.areaLevels.length && !(f.area ?? "").startsWith(EXACT) && f.area !== NONE;
  const dimLabel = (d: By) => (d === "area" ? levelLabel(s.areaLevels, areaLevel) : DIM_LABEL[d] ?? d);
  const tabs: By[] = [...b.measure.dims.filter((d) => d !== "area" ? !f[d] : areaHasDepth), "record"];
  const crumbs = breadcrumbs(f, ctx, `${s.profile.name || "State"} total`);
  const hrefFor = (key: string, href?: string | null) => {
    if (b.by === "record") return href ?? "#";
    return `${mPath}${toQuery(withFilter(f, b.by as Dim, key))}`;
  };
  const sum = Math.round(b.groups.reduce((a, g) => a + g.value, 0) * 100) / 100;
  const family = Object.values(MEASURES).filter((m) => m.family === b.measure.family);
  const dataHref = `/api/explore/${b.measure.key}${toQuery(f, { by: b.by, format: "csv", public: isPublic ? "1" : undefined })}`;
  return (
    <div>
      <PageHeader icon={ChartColumn}
        crumbs={<Breadcrumbs crumbs={crumbs} base={mPath} />}
        title={`${b.measure.label}: ${fmt(b.total)}`}
        subtitle={<>{b.count} {b.measure.family === "budget" ? (b.count === 1 ? "entry" : "entries") : (b.count === 1 ? "record" : "records")}{isPublic ? " · published data only" : ""} · broken down by <b>{dimLabel(b.by)}</b></>}
        actions={<a className="btn-soft btn-sm" href={dataHref}>Download CSV</a>}
      />
      <div className="mb-3 flex flex-wrap gap-1.5 text-sm">
        <span className="py-1 muted">Measure:</span>
        {family.map((m) => <Link key={m.key} href={`${base}/${m.key}${toQuery(Object.fromEntries(Object.entries(f).filter(([d]) => m.dims.includes(d as Dim))), { by: b.by })}`} className={`rounded-md px-2.5 py-1 no-underline ${m.key === b.measure.key ? "bg-brand text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-brand-mist"}`}>{m.label}</Link>)}
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5 text-sm">
        <span className="py-1 muted">Break down by:</span>
        {tabs.map((d) => <Link key={d} href={`${mPath}${toQuery(f, { by: d })}`} className={`rounded-md px-2.5 py-1 no-underline ${d === b.by ? "bg-accent text-slate-900 font-semibold" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-brand-mist"}`}>{dimLabel(d)}</Link>)}
        {Object.keys(f).length > 0 && <Link href={mPath} className="rounded-md px-2.5 py-1 text-red-700 no-underline hover:bg-red-50">Clear filters</Link>}
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <Card icon={ChartColumn} className="lg:col-span-2" title={`By ${dimLabel(b.by).toLowerCase()}`}>
          {b.groups.length ? <BarList data={b.groups.slice(0, 25).map((g) => ({ label: g.label, value: Math.max(0, g.value), display: fmt(g.value), href: hrefFor(g.key, g.href) }))} format={fmt} /> : <p className="muted text-sm">No records match these filters.</p>}
          {b.groups.length > 25 && <p className="mt-2 text-xs muted">Showing the top 25 of {b.groups.length}; the table lists all.</p>}
        </Card>
        <Card icon={Table} tone="slate" className="lg:col-span-3 overflow-x-auto" title="Breakdown table">
          <table className="tbl">
            <thead><tr><th>{dimLabel(b.by)}</th><th className="r">{b.measure.label}</th><th className="r">Share</th><th className="r">{b.measure.family === "budget" ? "Entries" : "Count"}</th></tr></thead>
            <tbody>
              {b.groups.map((g) => (
                <tr key={g.key}>
                  <td><Link href={hrefFor(g.key, g.href)} className="drill">{g.label}</Link></td>
                  <td className="r"><Link href={hrefFor(g.key, g.href)} className="drill">{fmt(g.value)}</Link></td>
                  <td className="r">{b.total ? `${((g.value / b.total) * 100).toFixed(1)}%` : "–"}</td>
                  <td className="r">{g.count}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td>Total</td><td className="r">{fmt(sum)}</td><td className="r">100%</td><td className="r">{b.count}</td></tr></tfoot>
          </table>
          <p className={`mt-2 text-xs ${Math.abs(sum - b.total) < 0.01 ? "text-emerald-700" : "text-red-700"}`}>{Math.abs(sum - b.total) < 0.01 ? "✓ Rows add up to the total above." : `Rows sum to ${fmt(sum)}, total is ${fmt(b.total)}.`}</p>
          {b.by !== "record" && <p className="mt-1 text-xs muted">Click a row to drill down. Breadcrumbs above step back up. The URL is shareable.</p>}
        </Card>
      </div>
    </div>
  );
}

export const measureFromParam = (m: string): MeasureKey | null => (m in MEASURES ? (m as MeasureKey) : null);
void without;
