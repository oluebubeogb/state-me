import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { indicatorSummaries } from "@/lib/explore";
import { toQuery } from "@/lib/drill";
import { num, pct } from "@/lib/format";
import { Card, PageHeader, StatusChip, DrillNum } from "@/components/ui";
import { Target } from "lucide-react";

export const metadata = { title: "Results framework" };
const TONE = { on_track: "green", at_risk: "amber", off_track: "red", no_data: "slate" } as const;
export default async function Page() {
  const { s, lk } = await pageCtx();
  const nodes = await db.select().from(schema.resultNodes).orderBy(asc(schema.resultNodes.code));
  const sums = await indicatorSummaries({ publicOnly: false });
  const kids = (pid: string | null) => nodes.filter((n) => n.parentId === pid);
  const inds = (nid: string) => sums.filter((x) => x.indicator.resultNodeId === nid);
  const countUnder = (goalId: string) => sums.filter((x) => x.goal === goalId);
  return (
    <div>
      <PageHeader icon={Target} title="Results framework" subtitle={`${s.profile.planTitle}: goals › outcomes › outputs › indicators. Latest approved value against its target.`} actions={<Link href="/results/scorecard" className="btn-soft btn-sm">MDA scorecards</Link>} />
      <div className="space-y-4">
        {kids(null).map((g) => {
          const c = countUnder(g.id);
          return (
            <Card icon={Target} key={g.id} title={<span>{g.code} · {g.title}</span>} actions={<span className="flex gap-1 text-xs">{(["on_track", "at_risk", "off_track"] as const).map((st) => <Link key={st} href={`/explore/indicators.count${toQuery({ goal: g.id, status: st })}`} className="no-underline"><StatusChip tone={TONE[st]}>{c.filter((x) => x.status === st).length} {st.replace("_", " ")}</StatusChip></Link>)}</span>}>
              {kids(g.id).map((o) => (
                <div key={o.id} className="mb-3 rounded-2xl bg-[var(--brand-mist)] p-3">
                  <div className="text-sm font-semibold">{o.code} · {o.title} {o.mdaId && <span className="font-normal muted">({lk.byId.get(o.mdaId)?.name})</span>}</div>
                  {kids(o.id).map((op) => (
                    <div key={op.id} className="mt-1 pl-3">
                      <div className="text-xs muted">Output {op.code} · {op.title}</div>
                      <table className="tbl mt-1"><tbody>{inds(op.id).map((x) => (
                        <tr key={x.indicator.id}><td className="w-20"><Link href={`/results/indicators/${x.indicator.id}`}>{x.indicator.code}</Link></td><td><Link href={`/results/indicators/${x.indicator.id}`} className="drill">{x.indicator.name}</Link></td>
                          <td className="r whitespace-nowrap">baseline {num(x.indicator.baselineValue, 1)}</td>
                          <td className="r whitespace-nowrap"><DrillNum href={`/results/indicators/${x.indicator.id}#values`}>{x.actual == null ? "–" : num(x.actual, 1)}</DrillNum> / {x.target == null ? "–" : num(x.target, 1)} {x.indicator.unit} ({x.period ?? "–"})</td>
                          <td className="r">{pct(x.achievement)}</td><td><StatusChip tone={TONE[x.status]}>{x.status.replace("_", " ")}</StatusChip></td></tr>
                      ))}</tbody></table>
                    </div>
                  ))}
                </div>
              ))}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
