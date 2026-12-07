import Link from "next/link";
import Dashboard from "@/components/Dashboard";
import FilterBar from "@/components/FilterBar";
import { PageHeader, Notice } from "@/components/ui";
import { LayoutDashboard } from "lucide-react";
import { parseFilters } from "@/lib/drill";
import { pageCtx, type Sp } from "@/lib/page";
import { isStatewide, roleLabel } from "@/lib/rbac";

export const metadata = { title: "Executive dashboard" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const { s, lk, v } = await pageCtx();
  const f = parseFilters(sp);
  if (!("fy" in sp)) { const cur = lk.fys.find((y) => y.isCurrent); if (cur) f.fy = cur.id; }
  const scoped = v && !isStatewide(v.actor);
  return (
    <div>
      <PageHeader eyebrow={`Executive overview · ${lk.fys.find((y) => y.id === f.fy)?.label ?? "all years"}`} icon={LayoutDashboard} title="The state of delivery" subtitle={<>{s.profile.executiveTitle}&apos;s dashboard for {s.profile.officialName}. Every number opens its breakdown.</>}
        actions={<><Link href="/reports" className="btn-soft btn-sm">Reports &amp; exports</Link><Link href="/ask" className="btn-primary btn-sm">Ask the data</Link></>} />
      {sp.err && <div className="mb-3"><Notice tone="error">{String(sp.err)}</Notice></div>}
      {sp.msg && <div className="mb-3"><Notice tone="ok">{String(sp.msg)}</Notice></div>}
      {sp.denied && <div className="mb-3"><Notice tone="warn">You do not have access to that page.</Notice></div>}
      {scoped && <div className="mb-3"><Notice>Showing data in your scope only ({roleLabel(v!.actor.role, s.areaLevels[0]?.label)}).</Notice></div>}
      <FilterBar f={f} action="/dashboard" />
      <Dashboard f={f} summary={{ page: "dashboard" }} back="/dashboard" />
    </div>
  );
}
