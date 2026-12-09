import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { scopeOf } from "@/lib/rbac";
import { REPORT_STATUSES } from "@/lib/citizen";
import { fmtDate } from "@/lib/format";
import { Card, PageHeader, StatusChip } from "@/components/ui";
import { toQuery } from "@/lib/drill";
import { requireViewer } from "@/lib/auth";
import { MessageSquareText } from "lucide-react";

export const metadata = { title: "Citizen feedback" };
const tone = (s: string) => (s === "resolved" || s === "closed" ? "green" : s === "rejected" ? "slate" : s === "new" ? "red" : s === "assigned" || s === "in_progress" ? "blue" : "amber") as "green";
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const v = await requireViewer();
  const { s, lk } = await pageCtx();
  const rows = await db.select({ r: schema.citizenReports, path: schema.areas.path }).from(schema.citizenReports).leftJoin(schema.areas, eq(schema.areas.id, schema.citizenReports.areaId)).orderBy(desc(schema.citizenReports.createdAt));
  const sc = scopeOf(v.actor);
  const f = { status: one(sp.status), mda: one(sp.mda), category: one(sp.category), moderation: one(sp.moderation), urgency: one(sp.urgency) };
  const list = rows.filter(({ r, path }) => (!sc.mdaId || r.mdaId === sc.mdaId) && (!sc.areaPath || (path ?? "").startsWith(sc.areaPath)))
    .filter(({ r }) => (!f.status || r.status === f.status) && (!f.mda || r.mdaId === f.mda) && (!f.category || r.category === f.category) && (!f.urgency || r.urgency === f.urgency) && (f.moderation ? r.moderation === f.moderation : r.moderation !== "spam"));
  const counts = REPORT_STATUSES.map((st) => [st, list.filter((x) => x.r.status === st).length] as const);
  return (
    <div>
      <PageHeader icon={MessageSquareText} tone="violet" title="Citizen feedback" subtitle="Triage, assign, respond and moderate. AI suggestions are only applied when a person accepts them." actions={<Link href={`/explore/reports.count${toQuery({})}`} className="btn-soft btn-sm">Analyse</Link>} />
      <div className="mb-3 flex flex-wrap gap-2">{counts.map(([st, n]) => <Link key={st} href={`/feedback?status=${st}`} className="no-underline"><StatusChip tone={tone(st)}>{st.replace("_", " ")}: {n}</StatusChip></Link>)}<Link href="/feedback?moderation=spam" className="no-underline"><StatusChip>spam</StatusChip></Link><Link href="/feedback" className="text-sm">clear</Link></div>
      <form className="mb-3 flex flex-wrap gap-2 text-sm">
        <select name="category" defaultValue={f.category} className="input w-auto py-1"><option value="">All categories</option>{s.citizenCategories.map((c) => <option key={c}>{c}</option>)}</select>
        <select name="mda" defaultValue={f.mda} className="input w-auto py-1"><option value="">All MDAs</option>{lk.mdas.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        <select name="urgency" defaultValue={f.urgency} className="input w-auto py-1"><option value="">Any urgency</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select>
        <select name="moderation" defaultValue={f.moderation} className="input w-auto py-1"><option value="">Not spam</option><option value="pending">Pending moderation</option><option value="approved">Approved</option><option value="hidden">Hidden</option><option value="spam">Spam</option></select>
        <button className="btn-soft btn-sm">Filter</button>
      </form>
      <Card className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Code</th><th>Report</th><th>Category</th><th>{s.areaLevels[0]?.label ?? "Area"}</th><th>MDA</th><th>Urgency</th><th>Status</th><th>Moderation</th><th>Received</th></tr></thead>
          <tbody>{list.map(({ r, path }) => { const top = path ? lk.areaById.get(path.split("/")[1]) : null; return (
            <tr key={r.id}><td className="font-mono text-xs"><Link href={`/feedback/${r.id}`}>{r.trackingCode}</Link></td><td><Link href={`/feedback/${r.id}`} className="drill">{r.title}</Link>{r.duplicateOf && <span className="ml-1 text-xs muted">(possible duplicate)</span>}</td><td>{r.category}</td><td>{top?.name ?? "–"}</td><td>{r.mdaId ? lk.byId.get(r.mdaId)?.name : <span className="muted">unassigned</span>}</td>
              <td>{r.urgency === "high" ? <StatusChip tone="red">high</StatusChip> : r.urgency}</td><td><StatusChip tone={tone(r.status)}>{r.status.replace("_", " ")}</StatusChip></td><td className="text-xs">{r.moderation}</td><td className="text-xs">{fmtDate(r.createdAt, s.profile.timezone)}</td></tr>); })}</tbody>
        </table>
        <p className="mt-2 text-xs muted">{list.length} reports</p>
      </Card>
    </div>
  );
}
