import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { indicatorStatus } from "@/lib/budget-math";
import { num, pct } from "@/lib/format";
import { toQuery } from "@/lib/drill";
import { Card, PageHeader, StatusChip } from "@/components/ui";
import { PageSummary } from "@/components/v2/blocks";
import { Target, CalendarDays, Layers } from "lucide-react";
import { Lines } from "@/components/charts";
import SourceNote from "@/components/SourceNote";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { lk } = await pageCtx();
  const [ind] = await db.select().from(schema.indicators).where(and(eq(schema.indicators.id, id), eq(schema.indicators.published, true)));
  if (!ind) notFound();
  const [targets, actuals] = await Promise.all([db.select().from(schema.indicatorTargets).where(eq(schema.indicatorTargets.indicatorId, id)), db.select().from(schema.indicatorActuals).where(and(eq(schema.indicatorActuals.indicatorId, id), eq(schema.indicatorActuals.lifecycle, "published")))]);
  const periods = [...new Set([...targets.map((t) => t.period), ...actuals.map((a) => a.period)])].sort();
  const head = (p: string) => actuals.find((a) => a.period === p && !Object.keys(a.dimension).length)?.value ?? null;
  const dis = actuals.filter((a) => Object.keys(a.dimension).length);
  return (
    <div>
      <PageHeader crumbs={<nav className="mb-2 text-sm"><Link href="/open-data">Open data</Link> › <Link href={`/open-data/explore/indicators.count${toQuery(ind.mdaId ? { mda: ind.mdaId } : {})}`}>Indicators</Link></nav>} title={`${ind.code} · ${ind.name}`}
        subtitle={<>{ind.mdaId ? lk.byId.get(ind.mdaId)?.name : ""} · unit: {ind.unit} · baseline {num(ind.baselineValue, 1)} ({ind.baselinePeriod}) · {ind.direction === "decrease" ? "lower is better" : "higher is better"}</>} icon={Target} tone="violet" />
      <div className="mb-5"><PageSummary page="indicator" id={ind.id} publicOnly /></div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card icon={Target} className="lg:col-span-2" title="Target and approved values">
          <Lines periods={periods} format={(n) => num(n, 1)} series={[{ name: "Target", color: "var(--accent)", dashed: true, values: periods.map((p) => targets.find((t) => t.period === p)?.value ?? null) }, { name: "Actual", color: "var(--brand)", values: periods.map(head), hrefs: periods.map((p) => `#p-${p}`) }]} />
        </Card>
        <Card icon={CalendarDays} tone="amber" title="By period">
          <table className="tbl"><thead><tr><th>Period</th><th className="r">Target</th><th className="r">Actual</th><th>Status</th></tr></thead>
            <tbody>{periods.map((p) => { const t = targets.find((x) => x.period === p)?.value ?? null; const a = head(p); const st = indicatorStatus(ind, t, a); return <tr key={p} id={`p-${p}`}><td>{p}</td><td className="r">{num(t, 1)}</td><td className="r">{a == null ? "–" : num(a, 1)}</td><td><StatusChip tone={st.status === "on_track" ? "green" : st.status === "at_risk" ? "amber" : st.status === "off_track" ? "red" : "slate"}>{pct(st.achievement)}</StatusChip></td></tr>; })}</tbody></table>
        </Card>
      </div>
      {dis.length > 0 && <Card icon={Layers} tone="sky" className="mt-4" title="Disaggregated values"><table className="tbl"><thead><tr><th>Period</th><th>Group</th><th className="r">Value</th><th>Source</th></tr></thead><tbody>{dis.map((a) => <tr key={a.id}><td>{a.period}</td><td>{Object.entries(a.dimension).map(([k, v]) => `${k}: ${v}`).join(", ")}</td><td className="r">{num(a.value, 1)}</td><td><SourceNote fileId={a.sourceFileId} sourceRef={a.sourceRef} publicView /></td></tr>)}</tbody></table></Card>}
      <p className="mt-3 text-xs muted">Data source: {ind.dataSource ?? "–"} · reported {ind.frequency}. Only values verified and approved by the M&amp;E office are shown.</p>
    </div>
  );
}
