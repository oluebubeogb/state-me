import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { can, inScope } from "@/lib/rbac";
import { requireViewer } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { periodLong } from "@/lib/me-reports";
import { Card, PageHeader, Notice, LifecycleBadge } from "@/components/ui";
import LifecycleActions from "@/components/LifecycleActions";
import MeReportForm from "@/components/MeReportForm";
import { FileStack, FileText, History } from "lucide-react";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Sp }) {
  const { id } = await params;
  const sp = await searchParams;
  const v = await requireViewer();
  const { s, lk } = await pageCtx();
  const [r] = await db.select().from(schema.meReports).where(eq(schema.meReports.id, id));
  if (!r || (r.mdaId && !inScope(v.actor, { mdaId: r.mdaId }))) notFound();
  const hist = await db.select().from(schema.auditLog).where(and(eq(schema.auditLog.entityType, "me_report"), eq(schema.auditLog.entityId, id))).orderBy(desc(schema.auditLog.at)).limit(20);
  const editable = can(v.actor, "content.edit") && (r.lifecycle === "draft" || r.lifecycle === "in_review");
  return (
    <div>
      <PageHeader icon={FileStack} crumbs={<nav className="mb-2 text-sm"><Link href="/publications">M&amp;E reports</Link></nav>} title={r.title} subtitle={<>{periodLong(r, s.profile.fiscalYearStartMonth)} · <LifecycleBadge l={r.lifecycle} /> {r.lifecycle === "published" && <>· <Link href={`/me-reports/${r.slug}`}>public page</Link></>} · <a href={`/api/me-reports/${r.slug}/pdf`}>PDF</a></>}
        actions={<LifecycleActions type="me_report" id={r.id} item={{ lifecycle: r.lifecycle, prevLifecycle: r.prevLifecycle, mdaId: r.mdaId }} back={`/publications/${r.id}`} />} />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      {sp.msg && <div className="mb-3"><Notice tone="ok">{one(sp.msg)}</Notice></div>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card icon={FileText} className="lg:col-span-2" title={editable ? "Edit" : "Report"}>
          {editable ? <MeReportForm r={r} lk={lk} lockMda={v.actor.role === "mda_officer" ? v.actor.mdaId : null} /> : <><p className="font-medium">{r.summary}</p><div className="mt-3 whitespace-pre-wrap text-sm">{r.body}</div><p className="mt-3 text-xs muted">Unpublish to edit.</p></>}
        </Card>
        <Card icon={History} tone="slate" title="History"><ol className="space-y-1 text-xs">{hist.map((h) => <li key={h.id}><b>{h.action}</b> · {fmtDateTime(h.at, s.profile.timezone)}</li>)}</ol></Card>
      </div>
    </div>
  );
}
