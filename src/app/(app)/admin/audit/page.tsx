import Link from "next/link";
import { and, desc, eq, like, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { mustCan } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import { ScrollText } from "lucide-react";

export const metadata = { title: "Audit trail" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  await mustCan("audit.view");
  const sp = await searchParams;
  const { s } = await pageCtx();
  const entity = one(sp.entity), id = one(sp.id), action = one(sp.action), page = Math.max(0, Number(one(sp.page)) || 0);
  const conds: SQL[] = [];
  if (entity === "ai") conds.push(like(schema.auditLog.action, "ai.%"));
  else if (entity) conds.push(eq(schema.auditLog.entityType, entity));
  if (id) conds.push(eq(schema.auditLog.entityId, id));
  if (action) conds.push(like(schema.auditLog.action, `${action}%`));
  const where = conds.length ? and(...conds) : undefined;
  const rows = await db.select({ a: schema.auditLog, who: schema.users.displayName }).from(schema.auditLog).leftJoin(schema.users, eq(schema.users.id, schema.auditLog.actorId)).where(where).orderBy(desc(schema.auditLog.at)).limit(100).offset(page * 100);
  const [{ n, cost }] = await db.select({ n: sql<number>`count(*)::int`, cost: sql<string>`coalesce(sum(${schema.auditLog.costUsd}),0)` }).from(schema.auditLog).where(where);
  const qs = (p: number) => `/admin/audit?${new URLSearchParams({ ...(entity && { entity }), ...(id && { id }), ...(action && { action }), page: String(p) })}`;
  return (
    <div>
      <PageHeader icon={ScrollText} title="Audit trail" subtitle={`${n} entries${Number(cost) ? ` · AI cost logged: $${Number(cost).toFixed(4)}` : ""}`} />
      <form className="mb-3 flex flex-wrap gap-2 text-sm"><input name="entity" defaultValue={entity} placeholder="entity type (e.g. project, ai)" className="input w-48 py-1" /><input name="action" defaultValue={action} placeholder="action prefix (e.g. lifecycle)" className="input w-48 py-1" /><input name="id" defaultValue={id} placeholder="record id" className="input w-72 py-1" /><button className="btn-soft btn-sm">Filter</button><Link href="/admin/audit">clear</Link></form>
      <Card className="overflow-x-auto">
        <table className="tbl"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th className="r">AI cost</th><th>Details</th></tr></thead>
          <tbody>{rows.map(({ a, who }) => (
            <tr key={a.id}><td className="whitespace-nowrap text-xs">{fmtDateTime(a.at, s.profile.timezone)}</td><td className="text-xs">{who ?? (a.actorId ? a.actorId.slice(0, 8) : "system / public")}</td><td className="font-mono text-xs">{a.action}</td>
              <td className="text-xs">{a.entityType && <Link href={`/admin/audit?entity=${a.entityType}${a.entityId ? `&id=${a.entityId}` : ""}`}>{a.entityType}{a.entityId ? ` ${a.entityId.slice(0, 8)}` : ""}</Link>}</td>
              <td className="r text-xs">{a.costUsd ? `$${a.costUsd.toFixed(4)}` : ""}</td>
              <td className="max-w-md text-xs"><details><summary className="cursor-pointer muted">view</summary><pre className="whitespace-pre-wrap">{JSON.stringify({ before: a.before, after: a.after, meta: a.meta }, null, 1).slice(0, 3000)}</pre></details></td></tr>
          ))}</tbody></table>
        <div className="mt-2 flex gap-3 text-sm">{page > 0 && <Link href={qs(page - 1)}>← newer</Link>}{(page + 1) * 100 < n && <Link href={qs(page + 1)}>older →</Link>}</div>
      </Card>
    </div>
  );
}
