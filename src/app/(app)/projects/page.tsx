import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import FilterBar from "@/components/FilterBar";
import Breadcrumbs from "@/components/Breadcrumbs";
import { Card, PageHeader, Progress, RagBadge, LifecycleBadge, DrillNum } from "@/components/ui";
import { pageCtx, type Sp } from "@/lib/page";
import { applyFilters, breadcrumbs, parseFilters, toQuery, type Fact } from "@/lib/drill";
import { projectRows } from "@/lib/explore";
import { financialProgress, projectRag } from "@/lib/budget-math";
import { can, scopeOf } from "@/lib/rbac";
import { Route } from "lucide-react";

export const metadata = { title: "Project register" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const { s, lk, v, ctx, money } = await pageCtx();
  const f = parseFilters(await searchParams);
  const sc = scopeOf(v!.actor);
  const ps = (await projectRows({ publicOnly: false })).filter((p) => (!sc.mdaId || p.mda === sc.mdaId) && (!sc.areaPath || (p.areaPath ?? "").startsWith(sc.areaPath)));
  const paid = await db.select({ p: schema.payments.projectId, a: schema.payments.amount }).from(schema.payments).where(eq(schema.payments.status, "paid"));
  const pm = new Map<string, number>(); paid.forEach((x) => pm.set(x.p, (pm.get(x.p) ?? 0) + x.a));
  const facts = ps.map((p) => ({ p, recordId: p.id, recordLabel: p.title, recordHref: null, value: 1, areaPath: p.areaPath, dims: { fy: p.fy, sector: p.sector, mda: p.mda, status: p.status, rag: projectRag(p, s.rules) } })) as (Fact & { p: (typeof ps)[number] })[];
  const rows = (applyFilters(facts, f, ctx) as typeof facts).sort((a, b) => a.p.code.localeCompare(b.p.code));
  const totalSum = rows.reduce((a, r) => a + r.p.contractSum, 0), totalPaid = rows.reduce((a, r) => a + (pm.get(r.p.id) ?? 0), 0);
  return (
    <div>
      <PageHeader icon={Route} title="Project register" crumbs={<Breadcrumbs crumbs={breadcrumbs(f, ctx, "All projects")} base="/projects" />} subtitle={`${rows.length} projects`}
        actions={<><Link href={`/projects/map${toQuery(f)}`} className="btn-soft btn-sm">Map</Link>{can(v?.actor, "project.edit") && <Link href="/projects/new" className="btn-primary btn-sm">New project</Link>}</>} />
      <FilterBar f={f} action="/projects" show={["mda", "sector", "area", "status"]} />
      <Card className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Code</th><th>Project</th><th>MDA</th><th>{s.areaLevels[0]?.label} / location</th><th className="r">Contract sum</th><th className="r">Paid</th><th className="w-32">Physical</th><th className="w-32">Financial</th><th>Status</th><th>RAG</th><th>Lifecycle</th></tr></thead>
          <tbody>{rows.map(({ p, dims }) => (
            <tr key={p.id}>
              <td className="whitespace-nowrap"><Link href={`/projects/${p.id}`}>{p.code}</Link></td>
              <td><Link href={`/projects/${p.id}`} className="drill">{p.title}</Link></td>
              <td><Link className="drill" href={`/projects${toQuery({ ...f, mda: p.mda })}`}>{lk.byId.get(p.mda)?.name}</Link></td>
              <td>{p.areaId ? <Link className="drill" href={`/projects${toQuery({ ...f, area: p.areaPath!.split("/").filter(Boolean)[0] })}`}>{lk.byId.get(p.areaId)?.name}</Link> : "–"}</td>
              <td className="r"><DrillNum href={`/projects/${p.id}#payments`}>{money(p.contractSum)}</DrillNum></td>
              <td className="r"><DrillNum href={`/projects/${p.id}#payments`}>{money(pm.get(p.id) ?? 0)}</DrillNum></td>
              <td><Progress value={p.physicalProgress} /></td>
              <td><Progress value={financialProgress(pm.get(p.id) ?? 0, p.contractSum)} color="var(--accent)" /></td>
              <td className="capitalize">{p.status}</td>
              <td><Link href={`/projects${toQuery({ ...f, rag: dims.rag as string })}`} className="no-underline"><RagBadge rag={dims.rag as "green"} /></Link></td>
              <td><LifecycleBadge l={p.lifecycle} /></td>
            </tr>
          ))}</tbody>
          <tfoot><tr><td colSpan={4}>Total ({rows.length})</td><td className="r"><DrillNum href={`/explore/projects.contract${toQuery(f)}`}>{money(totalSum)}</DrillNum></td><td className="r"><DrillNum href={`/explore/projects.paid${toQuery(f)}`}>{money(totalPaid)}</DrillNum></td><td colSpan={5}></td></tr></tfoot>
        </table>
      </Card>
    </div>
  );
}
