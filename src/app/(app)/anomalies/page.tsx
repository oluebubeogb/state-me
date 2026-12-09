import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { can, inScope } from "@/lib/rbac";
import { fmtDate } from "@/lib/format";
import { requireViewer } from "@/lib/auth";
import { Card, PageHeader, StatusChip, Empty } from "@/components/ui";
import { anomalyDecision, rescanAnomalies } from "@/app/actions/ai";
import { TriangleAlert } from "lucide-react";

export const metadata = { title: "Anomaly flags" };
const RULE: Record<string, string> = { spend_vs_progress: "Spend ahead of progress", payment_above_progress: "Payments above progress", stalled: "Stalled", overdue: "Overdue" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const v = await requireViewer();
  const { s, lk } = await pageCtx();
  const status = one(sp.status) || "open";
  const rows = await db.select({ a: schema.anomalies, p: schema.projects, path: schema.areas.path }).from(schema.anomalies).innerJoin(schema.projects, eq(schema.projects.id, schema.anomalies.projectId)).leftJoin(schema.areas, eq(schema.areas.id, schema.projects.areaId)).orderBy(desc(schema.anomalies.createdAt));
  const mine = rows.filter((x) => inScope(v.actor, { mdaId: x.p.mdaId, areaPath: x.path }));
  const list = mine.filter((x) => x.a.status === status && (!one(sp.rule) || x.a.rule === one(sp.rule)));
  const decide = can(v.actor, "visit.verify");
  return (
    <div>
      <PageHeader icon={TriangleAlert} tone="amber" title="Anomaly flags" subtitle={`Automatic checks: spending or payments ahead of physical progress (gap over ${s.rules.spendProgressGap} points), projects stalled for more than ${s.rules.stalledDays} days, and overdue projects. Flags are prompts for a human check, not findings.`} actions={decide && <form action={rescanAnomalies}><button className="btn-soft btn-sm">Re-scan now</button></form>} />
      <div className="mb-3 flex flex-wrap gap-2 text-sm">{["open", "confirmed", "dismissed"].map((st) => <Link key={st} href={`/anomalies?status=${st}`} className={st === status ? "font-bold" : ""}>{st} ({mine.filter((x) => x.a.status === st).length})</Link>)}
        <span className="muted">|</span>{Object.entries(RULE).map(([k, l]) => <Link key={k} href={`/anomalies?status=${status}&rule=${k}`}>{l} ({mine.filter((x) => x.a.status === status && x.a.rule === k).length})</Link>)}</div>
      <Card>
        {!list.length ? <Empty>No flags here.</Empty> : <table className="tbl"><thead><tr><th>Severity</th><th>Rule</th><th>Project</th><th>MDA</th><th>Finding</th><th>Flagged</th><th /></tr></thead>
          <tbody>{list.map(({ a, p }) => (
            <tr key={a.id}><td><StatusChip tone={a.severity === "high" ? "red" : a.severity === "medium" ? "amber" : "slate"}>{a.severity}</StatusChip></td><td>{RULE[a.rule] ?? a.rule}</td><td><Link href={`/projects/${p.id}`} className="drill">{p.code}</Link> <span className="text-xs muted">{p.title}</span></td><td>{lk.byId.get(p.mdaId)?.name}</td><td className="text-sm">{a.message}</td><td className="text-xs">{fmtDate(a.createdAt, s.profile.timezone)}</td>
              <td>{decide && <div className="flex gap-1">{a.status !== "confirmed" && <form action={anomalyDecision}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value="confirmed" /><input type="hidden" name="back" value={`/anomalies?status=${status}`} /><button className="btn-primary btn-sm">Confirm</button></form>}{a.status !== "dismissed" && <form action={anomalyDecision}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value="dismissed" /><input type="hidden" name="back" value={`/anomalies?status=${status}`} /><button className="btn-soft btn-sm">Dismiss</button></form>}</div>}</td></tr>
          ))}</tbody></table>}
      </Card>
    </div>
  );
}
