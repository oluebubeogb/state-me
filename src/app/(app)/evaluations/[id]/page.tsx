import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { can } from "@/lib/rbac";
import { Card, PageHeader, StatusChip, LifecycleBadge } from "@/components/ui";
import LifecycleActions from "@/components/LifecycleActions";
import SourceNote from "@/components/SourceNote";
import EvaluationForm from "@/components/EvaluationForm";
import { saveRecommendation } from "@/app/actions/results";
import { ClipboardList, FlaskConical, ListChecks, PenLine, Search } from "lucide-react";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { lk, v } = await pageCtx();
  const [e] = await db.select().from(schema.evaluations).where(eq(schema.evaluations.id, id));
  if (!e) notFound();
  const recs = await db.select().from(schema.recommendations).where(eq(schema.recommendations.evaluationId, id));
  const findings = await db.select().from(schema.contentItems).where(eq(schema.contentItems.evaluationId, id));
  const edit = can(v?.actor, "evaluation.edit");
  const mdaSel = (d?: string | null) => <select name="mdaId" defaultValue={d ?? ""} className="input py-1"><option value="">–</option>{lk.mdas.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>;
  return (
    <div>
      <PageHeader icon={FlaskConical} crumbs={<nav className="mb-2 text-sm"><Link href="/evaluations">Evaluations</Link></nav>} title={e.title} subtitle={<>{e.kind} evaluation · {e.mdaId ? lk.byId.get(e.mdaId)?.name : "cross-government"} · {e.plannedStart} → {e.plannedEnd} · <StatusChip tone="blue">{e.stage}</StatusChip> <LifecycleBadge l={e.lifecycle} /></>} actions={<LifecycleActions type="evaluation" id={e.id} item={{ lifecycle: e.lifecycle, prevLifecycle: e.prevLifecycle, mdaId: e.mdaId }} back={`/evaluations/${e.id}`} />} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card icon={ClipboardList} tone="sky" title="Terms of reference"><p className="whitespace-pre-wrap text-sm">{e.tor || "Not written yet."}</p><SourceNote fileId={e.sourceFileId} /></Card>
        <Card icon={Search} tone="amber" title="Findings"><p className="whitespace-pre-wrap text-sm">{e.findings || "No findings yet."}</p>
          {findings.length > 0 && <ul className="mt-2 text-sm">{findings.map((f) => <li key={f.id}><Link href={`/content/${f.id}`}>{f.title}</Link> <LifecycleBadge l={f.lifecycle} /></li>)}</ul>}</Card>
      </div>
      <Card icon={ListChecks} tone="green" className="mt-4" title="Recommendations and management response" id="recs">
        <table className="tbl">
          <thead><tr><th>Recommendation</th><th>Responsible</th><th>Response</th><th>Agreed action</th><th>Due</th><th>Status</th></tr></thead>
          <tbody>{recs.map((r) => edit ? (
            <tr key={r.id}><td colSpan={6}>
              <form action={saveRecommendation} className="grid gap-2 text-sm md:grid-cols-[2fr_1fr_1fr_2fr_1fr_1fr_auto]">
                <input type="hidden" name="id" value={r.id} /><input type="hidden" name="evaluationId" value={e.id} />
                <textarea name="text" defaultValue={r.text} rows={2} className="input py-1" />{mdaSel(r.responsibleMdaId)}
                <select name="response" defaultValue={r.response ?? ""} className="input py-1"><option value="">Awaiting</option><option value="accepted">Accepted</option><option value="partially">Partially accepted</option><option value="rejected">Rejected</option></select>
                <input name="action" defaultValue={r.action ?? ""} className="input py-1" placeholder="Agreed action" /><input type="date" name="dueDate" defaultValue={r.dueDate ?? ""} className="input py-1" />
                <select name="status" defaultValue={r.status} className="input py-1"><option value="open">Open</option><option value="in_progress">In progress</option><option value="done">Done</option></select>
                <button className="btn-soft btn-sm">Save</button>
              </form><SourceNote fileId={r.sourceFileId} sourceRef={r.sourceRef} />
            </td></tr>
          ) : (
            <tr key={r.id}><td>{r.text}</td><td>{r.responsibleMdaId ? lk.byId.get(r.responsibleMdaId)?.name : "–"}</td><td>{r.response ?? "awaiting"}</td><td>{r.action}</td><td>{r.dueDate}</td><td><StatusChip tone={r.status === "done" ? "green" : r.status === "in_progress" ? "blue" : "amber"}>{r.status}</StatusChip></td></tr>
          ))}</tbody>
        </table>
        {edit && <form action={saveRecommendation} className="mt-3 flex gap-2 text-sm"><input type="hidden" name="evaluationId" value={e.id} /><input name="text" required placeholder="New recommendation" className="input py-1" />{mdaSel()}<button className="btn-primary btn-sm">Add</button></form>}
      </Card>
      {edit && <Card icon={PenLine} tone="violet" className="mt-4" title="Edit evaluation"><EvaluationForm e={e} lk={lk} /></Card>}
    </div>
  );
}
