import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { can } from "@/lib/rbac";
import { NARRATIVE_LABEL, buildFacts, type NarrativeKind } from "@/lib/narratives";
import { requireViewer } from "@/lib/auth";
import { Card, PageHeader, Notice } from "@/components/ui";
import LifecycleActions from "@/components/LifecycleActions";
import { saveNarrativeAction } from "@/app/actions/ai";
import { Database, FileText } from "lucide-react";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Sp }) {
  const { id } = await params;
  const sp = await searchParams;
  const v = await requireViewer();
  const { lk } = await pageCtx();
  const [n] = await db.select().from(schema.narratives).where(eq(schema.narratives.id, id));
  if (!n) notFound();
  const { facts } = await buildFacts(n.kind as NarrativeKind, n.period, n.scope);
  const editable = can(v.actor, "content.edit") && (n.lifecycle === "draft" || n.lifecycle === "in_review");
  return (
    <div>
      <PageHeader icon={FileText} crumbs={<nav className="mb-2 text-sm"><Link href="/reports">Reports</Link></nav>} title={`${NARRATIVE_LABEL[n.kind as NarrativeKind] ?? n.kind} · ${n.period}`} subtitle={<>{n.scope.mda ? lk.byId.get(n.scope.mda)?.name : "Whole state"} · {n.source === "ai" ? "AI-worded draft, check every number against the facts" : "Rules-based draft"}</>}
        actions={<LifecycleActions type="narrative" id={n.id} item={{ lifecycle: n.lifecycle, prevLifecycle: n.prevLifecycle, mdaId: n.scope.mda ?? null }} back={`/reports/${n.id}`} />} />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card icon={FileText} title="Text">
          {editable ? <form action={saveNarrativeAction} className="space-y-2"><input type="hidden" name="id" value={n.id} /><textarea name="body" defaultValue={n.body} rows={16} className="input font-serif" /><button className="btn-primary btn-sm">Save edits</button></form> : <div className="whitespace-pre-wrap font-serif">{n.body}</div>}
        </Card>
        <Card icon={Database} tone="slate" title="Facts used (from the database, today)"><pre className="max-h-[480px] overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(facts, null, 2)}</pre></Card>
      </div>
    </div>
  );
}
