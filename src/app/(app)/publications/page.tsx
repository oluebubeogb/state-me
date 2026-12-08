import Link from "next/link";
import { FileStack } from "lucide-react";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { can, inScope } from "@/lib/rbac";
import { requireViewer } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { LIFECYCLES, LIFECYCLE_LABEL, type Lifecycle } from "@/lib/lifecycle";
import { filterByPeriod, parsePeriodFilter, PERIOD_LABEL, PERIOD_TYPES, periodLabel, type PeriodType } from "@/lib/me-reports";
import { Card, PageHeader, Notice, Empty, LifecycleBadge } from "@/components/ui";
import LifecycleActions from "@/components/LifecycleActions";

export const metadata = { title: "M&E reports" };

export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const v = await requireViewer();
  const { s, lk } = await pageCtx();
  const state = (one(sp.state) || "") as Lifecycle | "";
  const f = parsePeriodFilter(sp);
  const rows = (await db.select().from(schema.meReports)).filter((r) => !r.mdaId || inScope(v.actor, { mdaId: r.mdaId }));
  const list = filterByPeriod(rows.filter((r) => (state ? r.lifecycle === state : r.lifecycle !== "trashed")), f, s.profile.fiscalYearStartMonth);
  const q = (o: Record<string, string>) => { const p = new URLSearchParams({ ...(state ? { state } : {}), ...(f.type ? { type: f.type } : {}), ...(f.year ? { year: String(f.year) } : {}), ...o }); for (const [k, x] of [...p.entries()]) if (!x) p.delete(k); return `/publications?${p}`; };
  const years = [...new Set(rows.map((r) => r.year))].sort((a, b) => b - a);
  return (
    <div>
      <PageHeader icon={FileStack} title="M&E reports" subtitle="Annual, quarterly and monthly reports. Drafts go to review, and the M&E office publishes them to the public reports page." actions={can(v.actor, "content.edit") && <Link href="/publications/new" className="btn-primary btn-sm">New report</Link>} />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      {sp.msg && <div className="mb-3"><Notice tone="ok">{one(sp.msg)}</Notice></div>}
      <div className="mb-2 flex flex-wrap gap-1">
        <Link href={q({ state: "" })} className={`chip no-underline ${!state ? "bg-brand text-white" : "bg-slate-100 text-slate-700"}`}>All</Link>
        {LIFECYCLES.map((l) => <Link key={l} href={q({ state: l })} className={`chip no-underline ${l === state ? "bg-brand text-white" : "bg-slate-100 text-slate-700"}`}>{LIFECYCLE_LABEL[l]} ({rows.filter((r) => r.lifecycle === l).length})</Link>)}
      </div>
      <div className="mb-3 flex flex-wrap gap-1">
        <Link href={q({ type: "" })} className={`chip no-underline ${!f.type ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-700"}`}>Any period</Link>
        {PERIOD_TYPES.map((t) => <Link key={t} href={q({ type: t })} className={`chip no-underline ${f.type === t ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-700"}`}>{PERIOD_LABEL[t]}</Link>)}
        <span className="mx-1" />
        {years.map((y) => <Link key={y} href={q({ year: f.year === y ? "" : String(y) })} className={`chip no-underline ${f.year === y ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-700"}`}>{y}</Link>)}
      </div>
      <Card className="overflow-x-auto">
        {!list.length ? <Empty icon={FileStack}>No reports here yet.</Empty> : <table className="tbl"><thead><tr><th>Report</th><th>Period</th><th>MDA</th><th>Status</th><th>Published</th><th>Actions</th></tr></thead>
          <tbody>{list.map((r) => <tr key={r.id}><td><Link href={`/publications/${r.id}`} className="drill">{r.title}</Link></td><td className="text-xs whitespace-nowrap">{PERIOD_LABEL[r.periodType as PeriodType]} · {periodLabel(r)}</td><td className="text-xs">{r.mdaId ? lk.byId.get(r.mdaId)?.name : "Statewide"}</td><td><LifecycleBadge l={r.lifecycle} /></td><td className="text-xs">{fmtDate(r.publishedAt, s.profile.timezone)}</td><td><LifecycleActions type="me_report" id={r.id} item={{ lifecycle: r.lifecycle, prevLifecycle: r.prevLifecycle, mdaId: r.mdaId }} back={q({})} /></td></tr>)}</tbody></table>}
      </Card>
    </div>
  );
}
