import Link from "next/link";
import { eq, inArray, desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { canReview, inScope } from "@/lib/rbac";
import { num, fmtDateTime } from "@/lib/format";
import { Card, PageHeader, Empty, Notice } from "@/components/ui";
import { approveActualAction, verifyActualAction } from "@/app/actions/results";
import { requireViewer } from "@/lib/auth";
import { Camera, ClipboardCheck, Inbox, Library, Target } from "lucide-react";

export const metadata = { title: "Approvals" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const v = await requireViewer();
  const { s, lk } = await pageCtx();
  const acts = await db.select({ a: schema.indicatorActuals, ind: schema.indicators }).from(schema.indicatorActuals).innerJoin(schema.indicators, eq(schema.indicators.id, schema.indicatorActuals.indicatorId)).where(eq(schema.indicatorActuals.lifecycle, "in_review"));
  const visits = await db.select({ vi: schema.siteVisits, p: schema.projects, path: schema.areas.path }).from(schema.siteVisits).innerJoin(schema.projects, eq(schema.projects.id, schema.siteVisits.projectId)).leftJoin(schema.areas, eq(schema.areas.id, schema.projects.areaId)).where(eq(schema.siteVisits.status, "submitted")).orderBy(desc(schema.siteVisits.visitedAt));
  const content = await db.select().from(schema.contentItems).where(eq(schema.contentItems.lifecycle, "in_review"));
  const narr = await db.select().from(schema.narratives).where(inArray(schema.narratives.lifecycle, ["draft", "in_review"]));
  const pendingIngest = await db.select({ id: schema.ingestItems.id, sf: schema.ingestItems.sourceFileId }).from(schema.ingestItems).where(eq(schema.ingestItems.status, "pending"));
  const projById = new Map((await db.select({ id: schema.projects.id, mda: schema.projects.mdaId }).from(schema.projects)).map((p) => [p.id, p]));
  void projById;
  const visible = visits.filter((x) => inScope(v.actor, { mdaId: x.p.mdaId, areaPath: x.path }));
  const myActs = acts.filter((x) => inScope(v.actor, { mdaId: x.ind.mdaId }));
  return (
    <div>
      <PageHeader icon={ClipboardCheck} title="Approvals" subtitle="Everything waiting for a human decision. Nobody approves their own work." />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card icon={Target} title={`Indicator values (${myActs.length})`}>
          {!myActs.length ? <Empty>Nothing waiting.</Empty> : <table className="tbl"><tbody>{myActs.map(({ a, ind }) => (
            <tr key={a.id}><td><Link href={`/results/indicators/${ind.id}#values`}>{ind.code}</Link> {a.period} {Object.values(a.dimension).join("/")}</td><td className="r">{num(a.value, 1)} {ind.unit}</td><td className="text-xs">{a.verifiedAt ? "verified" : "submitted"}</td>
              <td>{!a.verifiedAt && canReview(v.actor, "verify", { submittedBy: a.submittedBy, mdaId: ind.mdaId }) && <form action={verifyActualAction}><input type="hidden" name="id" value={a.id} /><button className="btn-primary btn-sm">Verify</button></form>}
                {a.verifiedAt && canReview(v.actor, "approve", { submittedBy: a.submittedBy, verifiedBy: a.verifiedBy, mdaId: ind.mdaId }) && <form action={approveActualAction}><input type="hidden" name="id" value={a.id} /><button className="btn-primary btn-sm">Approve</button></form>}</td></tr>
          ))}</tbody></table>}
        </Card>
        <Card icon={Camera} tone="sky" title={`Site visits to verify (${visible.length})`}>
          {!visible.length ? <Empty>Nothing waiting.</Empty> : <table className="tbl"><tbody>{visible.slice(0, 30).map(({ vi, p }) => (
            <tr key={vi.id}><td><Link href={`/projects/${p.id}#visit-${vi.id}`}>{p.code}</Link> <span className="muted">{p.title}</span></td><td className="r">{vi.physicalProgress ?? "–"}%</td><td className="text-xs">{fmtDateTime(vi.visitedAt, s.profile.timezone)}</td></tr>
          ))}</tbody></table>}
        </Card>
        <Card icon={Library} tone="amber" title={`Content in review (${content.length})`}>
          {!content.length ? <Empty>Nothing waiting.</Empty> : <ul className="text-sm">{content.map((c) => <li key={c.id}><Link href={`/content/${c.id}`}>{c.title}</Link> <span className="muted">({c.kind.replace(/_/g, " ")}{c.mdaId ? ` · ${lk.byId.get(c.mdaId)?.name}` : ""})</span></li>)}</ul>}
        </Card>
        <Card icon={Inbox} tone="slate" title="Other queues">
          <ul className="space-y-1 text-sm">
            <li><Link href="/ingest">Document ingestion review queue</Link>: {pendingIngest.length} proposed records from {new Set(pendingIngest.map((x) => x.sf)).size} file(s)</li>
            <li><Link href="/reports">Narrative drafts</Link>: {narr.length}</li>
            <li><Link href="/feedback?status=new">New citizen reports</Link></li>
            <li><Link href="/anomalies">Open anomaly flags</Link></li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
