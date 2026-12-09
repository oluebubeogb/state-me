import Link from "next/link";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { can } from "@/lib/rbac";
import { Card, PageHeader, LifecycleBadge, StatusChip } from "@/components/ui";
import { FlaskConical } from "lucide-react";

export const metadata = { title: "Evaluations" };
export default async function Page() {
  const { lk, v } = await pageCtx();
  const evs = await db.select().from(schema.evaluations).orderBy(desc(schema.evaluations.plannedStart));
  const recs = await db.select().from(schema.recommendations);
  return (
    <div>
      <PageHeader icon={FlaskConical} title="Evaluations" subtitle="Evaluation plan, terms of reference, findings, recommendations and management response tracking." actions={can(v?.actor, "evaluation.edit") && <Link href="/evaluations/new" className="btn-primary btn-sm">New evaluation</Link>} />
      <Card>
        <table className="tbl">
          <thead><tr><th>Evaluation</th><th>Type</th><th>MDA</th><th>Stage</th><th>Planned</th><th className="r">Recommendations</th><th className="r">Responded</th><th className="r">Done</th><th>Status</th></tr></thead>
          <tbody>{evs.filter((e) => e.lifecycle !== "trashed").map((e) => { const r = recs.filter((x) => x.evaluationId === e.id); return (
            <tr key={e.id}><td><Link href={`/evaluations/${e.id}`} className="drill">{e.title}</Link></td><td>{e.kind}</td><td>{e.mdaId ? lk.byId.get(e.mdaId)?.name : "–"}</td><td><StatusChip tone={e.stage === "completed" ? "green" : "blue"}>{e.stage}</StatusChip></td><td className="text-xs">{e.plannedStart} → {e.plannedEnd}</td>
              <td className="r"><Link href={`/evaluations/${e.id}#recs`}>{r.length}</Link></td><td className="r"><Link href={`/evaluations/${e.id}#recs`}>{r.filter((x) => x.response).length}</Link></td><td className="r"><Link href={`/evaluations/${e.id}#recs`}>{r.filter((x) => x.status === "done").length}</Link></td><td><LifecycleBadge l={e.lifecycle} /></td></tr>); })}</tbody>
        </table>
      </Card>
    </div>
  );
}
