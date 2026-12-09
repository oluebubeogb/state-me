import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { indicatorStatus } from "@/lib/budget-math";
import { num, pct, fmtDateTime } from "@/lib/format";
import { can, canReview } from "@/lib/rbac";
import { Card, PageHeader, StatusChip, Notice } from "@/components/ui";
import { PageSummary } from "@/components/v2/blocks";
import { Target, ListChecks, PenLine } from "lucide-react";
import { Lines } from "@/components/charts";
import LifecycleActions from "@/components/LifecycleActions";
import SourceNote from "@/components/SourceNote";
import { addActualAction, approveActualAction, verifyActualAction } from "@/app/actions/results";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Sp }) {
  const { id } = await params;
  const sp = await searchParams;
  const { s, lk, v } = await pageCtx();
  const [ind] = await db.select().from(schema.indicators).where(eq(schema.indicators.id, id));
  if (!ind) notFound();
  const [targets, actuals] = await Promise.all([db.select().from(schema.indicatorTargets).where(eq(schema.indicatorTargets.indicatorId, id)), db.select().from(schema.indicatorActuals).where(eq(schema.indicatorActuals.indicatorId, id))]);
  const users = await db.select({ id: schema.users.id, n: schema.users.displayName }).from(schema.users);
  const uname = (x: string | null) => users.find((u) => u.id === x)?.n ?? "–";
  const ev = actuals.length ? await db.select().from(schema.media).where(and(eq(schema.media.ownerType, "indicator_actual"), inArray(schema.media.ownerId, actuals.map((a) => a.id)))) : [];
  const periods = [...new Set([...targets.map((t) => t.period), ...actuals.map((a) => a.period)])].sort();
  const head = (p: string) => actuals.find((a) => a.period === p && a.lifecycle === "published" && !Object.keys(a.dimension).length);
  const live = actuals.filter((a) => a.lifecycle !== "trashed").sort((a, b) => b.period.localeCompare(a.period) || JSON.stringify(a.dimension).localeCompare(JSON.stringify(b.dimension)));
  const node = ind.resultNodeId ? (await db.select().from(schema.resultNodes).where(eq(schema.resultNodes.id, ind.resultNodeId)))[0] : null;
  return (
    <div>
      <PageHeader crumbs={<nav className="mb-2 text-sm"><Link href="/results">Results framework</Link> › {node ? `${node.code} ${node.title}` : ""}</nav>} title={`${ind.code} · ${ind.name}`}
        subtitle={<>{ind.mdaId ? lk.byId.get(ind.mdaId)?.name : "No MDA"} · unit: {ind.unit} · {ind.direction === "decrease" ? "lower is better" : "higher is better"} · {ind.frequency} · baseline {num(ind.baselineValue, 1)} ({ind.baselinePeriod}) · source: {ind.dataSource ?? "–"}</>} icon={Target} tone="violet" />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      {sp.msg && <div className="mb-3"><Notice tone="ok">{one(sp.msg)}</Notice></div>}
      {ind.published && <div className="mb-5"><PageSummary page="indicator" id={ind.id} publicOnly={false} actor={v?.actor} back={`/results/indicators/${ind.id}`} /></div>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card icon={Target} className="lg:col-span-2" title="Target and approved values">
          <Lines periods={periods} format={(n) => num(n, 1)} series={[
            { name: "Target", color: "var(--accent)", dashed: true, values: periods.map((p) => targets.find((t) => t.period === p)?.value ?? null) },
            { name: "Actual (approved)", color: "var(--brand)", values: periods.map((p) => head(p)?.value ?? null), hrefs: periods.map((p) => `#p-${p}`) },
          ]} />
          <table className="tbl mt-3"><thead><tr><th>Period</th><th className="r">Target</th><th className="r">Actual</th><th className="r">Achievement</th><th>Status</th></tr></thead>
            <tbody>{periods.map((p) => { const t = targets.find((x) => x.period === p)?.value ?? null; const a = head(p)?.value ?? null; const st = indicatorStatus(ind, t, a); return <tr key={p}><td><a href={`#p-${p}`}>{p}</a></td><td className="r">{num(t, 1)}</td><td className="r"><a className="drill" href={`#p-${p}`}>{a == null ? "–" : num(a, 1)}</a></td><td className="r">{pct(st.achievement)}</td><td><StatusChip tone={st.status === "on_track" ? "green" : st.status === "at_risk" ? "amber" : st.status === "off_track" ? "red" : "slate"}>{st.status.replace("_", " ")}</StatusChip></td></tr>; })}</tbody></table>
        </Card>
        {can(v?.actor, "actual.submit") && (
          <Card icon={PenLine} tone="violet" title="Report a value">
            <form action={addActualAction} className="space-y-2 text-sm" encType="multipart/form-data">
              <input type="hidden" name="indicatorId" value={ind.id} />
              <div className="grid grid-cols-2 gap-2"><div><label className="label">Period</label><input name="period" required className="input py-1" defaultValue={lk.fys.find((y) => y.isCurrent)?.label} /></div><div><label className="label">Value</label><input name="value" type="number" step="any" required className="input py-1" /></div></div>
              {(ind.disaggregations as string[]).map((d) => <div key={d}><label className="label">Disaggregation: {d} (blank = total)</label><input name={`dim_${d}`} className="input py-1" placeholder={d === "sex" ? "female / male" : ""} /></div>)}
              <div><label className="label">{s.areaLevels[0]?.label} (optional)</label><select name="areaId" className="input py-1"><option value="">Statewide</option>{lk.areas.filter((a) => a.level === 0).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
              <div><label className="label">Notes / data source</label><input name="notes" className="input py-1" /></div>
              <div><label className="label">Evidence (PDF, image, spreadsheet, document)</label><input name="evidence" type="file" multiple className="input py-1" /></div>
              <div className="flex gap-2"><button name="submit" value="1" className="btn-primary btn-sm">Submit for verification</button><button name="submit" value="0" className="btn-soft btn-sm">Save draft</button></div>
            </form>
          </Card>
        )}
      </div>
      <Card icon={ListChecks} tone="slate" className="mt-4 overflow-x-auto" title="All reported values (verification workflow)" id="values">
        <table className="tbl">
          <thead><tr><th>Period</th><th>Disaggregation</th><th className="r">Value</th><th>Area</th><th>Submitted</th><th>Verified</th><th>Approved</th><th>Evidence</th><th>Lifecycle</th></tr></thead>
          <tbody>{live.map((a) => (
            <tr key={a.id} id={Object.keys(a.dimension).length ? undefined : `p-${a.period}`}>
              <td>{a.period}</td><td>{Object.entries(a.dimension).map(([k, x]) => `${k}: ${x}`).join(", ") || "Total"}</td><td className="r">{num(a.value, 1)}</td><td>{a.areaId ? lk.byId.get(a.areaId)?.name : "–"}</td>
              <td className="text-xs">{uname(a.submittedBy)}<br />{fmtDateTime(a.submittedAt, s.profile.timezone)}</td><td className="text-xs">{a.verifiedBy ? uname(a.verifiedBy) : "–"}</td><td className="text-xs">{a.approvedBy ? uname(a.approvedBy) : "–"}</td>
              <td className="text-xs">{ev.filter((e) => e.ownerId === a.id).map((e) => <a key={e.id} href={`/api/media/${e.key}`} className="block">{e.filename}</a>)}{a.notes && <span className="muted">{a.notes}</span>}<SourceNote fileId={a.sourceFileId} sourceRef={a.sourceRef} /></td>
              <td className="space-y-1">
                {a.lifecycle === "in_review" && !a.verifiedAt && v && canReview(v.actor, "verify", { submittedBy: a.submittedBy, mdaId: ind.mdaId }) && <form action={verifyActualAction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value={`/results/indicators/${ind.id}#values`} /><button className="btn-primary btn-sm">Verify</button></form>}
                {a.lifecycle === "in_review" && a.verifiedAt && v && canReview(v.actor, "approve", { submittedBy: a.submittedBy, verifiedBy: a.verifiedBy, mdaId: ind.mdaId }) && <form action={approveActualAction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value={`/results/indicators/${ind.id}#values`} /><button className="btn-primary btn-sm">Approve & publish</button></form>}
                <LifecycleActions type="indicator_actual" id={a.id} item={{ lifecycle: a.lifecycle, prevLifecycle: a.prevLifecycle, mdaId: ind.mdaId }} back={`/results/indicators/${ind.id}`} />
              </td>
            </tr>
          ))}</tbody>
        </table>
        <p className="mt-2 text-xs muted">Workflow: draft → submitted (in review) → verified by the M&amp;E directorate → approved and published. Nobody verifies or approves their own submission.</p>
      </Card>
    </div>
  );
}
