import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq, and } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { can, inScope } from "@/lib/rbac";
import { fmtDateTime } from "@/lib/format";
import { requireViewer } from "@/lib/auth";
import { Card, PageHeader, Notice } from "@/components/ui";
import LifecycleActions from "@/components/LifecycleActions";
import SourceNote from "@/components/SourceNote";
import ContentForm from "@/components/ContentForm";
import { featureNewsAction } from "@/app/actions/office";
import { History, Library, Newspaper, PenLine } from "lucide-react";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Sp }) {
  const { id } = await params;
  const sp = await searchParams;
  const v = await requireViewer();
  const { s, lk } = await pageCtx();
  const [c] = await db.select().from(schema.contentItems).where(eq(schema.contentItems.id, id));
  if (!c || (c.mdaId && !inScope(v.actor, { mdaId: c.mdaId }))) notFound();
  const hist = await db.select().from(schema.auditLog).where(and(eq(schema.auditLog.entityType, "content_item"), eq(schema.auditLog.entityId, id))).orderBy(desc(schema.auditLog.at)).limit(20);
  const editable = can(v.actor, "content.edit") && (c.lifecycle === "draft" || c.lifecycle === "in_review");
  return (
    <div>
      <PageHeader icon={Library} crumbs={<nav className="mb-2 text-sm"><Link href={`/content?state=${c.lifecycle}`}>Content</Link></nav>} title={c.title} subtitle={<>{c.kind.replace(/_/g, " ")} · {c.mdaId ? lk.byId.get(c.mdaId)?.name : "no MDA"} {c.projectId && <>· <Link href={`/projects/${c.projectId}`}>project</Link></>} {c.evaluationId && <>· <Link href={`/evaluations/${c.evaluationId}`}>evaluation</Link></>}</>}
        actions={<LifecycleActions type="content_item" id={c.id} item={{ lifecycle: c.lifecycle, prevLifecycle: c.prevLifecycle, mdaId: c.mdaId }} back={`/content/${c.id}`} />} />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card icon={PenLine} className="lg:col-span-2" title={editable ? "Edit" : "Content"}>
          {editable ? <ContentForm c={c} lk={lk} lockMda={v.actor.role === "mda_officer" ? v.actor.mdaId : null} /> : <div className="whitespace-pre-wrap">{c.body}</div>}
          <div className="mt-3"><SourceNote fileId={c.sourceFileId} sourceRef={c.sourceRef} /></div>
        </Card>
        {c.kind === "news" && can(v.actor, "office.manage") && (
          <Card icon={Newspaper} tone="slate" title="Public headline">
            <form action={featureNewsAction} className="space-y-2 text-sm">
              <input type="hidden" name="id" value={c.id} /><input type="hidden" name="back" value={`/content/${c.id}`} />
              <label className="flex items-center gap-2"><input type="checkbox" name="featured" defaultChecked={c.featured} />Feature on the home page (shown first once published)</label>
              <div><label className="label">Cover image</label><input type="file" name="cover" accept="image/jpeg,image/png,image/webp" className="input" />{c.coverMediaId && <p className="mt-1 text-xs muted">A cover image is set.</p>}</div>
              <button className="btn-primary btn-sm">Save</button>
            </form>
          </Card>
        )}
        <Card icon={History} tone="slate" title="History">
          <ol className="space-y-1 text-xs">{hist.map((h) => <li key={h.id}><b>{h.action}</b> · {fmtDateTime(h.at, s.profile.timezone)}</li>)}</ol>
        </Card>
      </div>
    </div>
  );
}
