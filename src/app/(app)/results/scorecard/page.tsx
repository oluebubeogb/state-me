import { pageCtx, one, type Sp } from "@/lib/page";
import { Card, PageHeader } from "@/components/ui";
import Scorecard from "@/components/Scorecard";
import { Building2 } from "lucide-react";

export const metadata = { title: "MDA scorecards" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const { lk } = await pageCtx();
  const fy = one(sp.fy) || lk.fys.find((y) => y.isCurrent)?.id;
  return (
    <div>
      <PageHeader icon={Building2} tone="sky" title="MDA scorecards" subtitle="Budget, projects, results and citizen feedback per MDA. Click any figure to see the records behind it." actions={<form className="flex gap-2"><select name="fy" defaultValue={fy} className="input py-1">{lk.fys.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}</select><button className="btn-soft btn-sm">Apply</button></form>} />
      <Card><Scorecard fy={fy} mdaHref={(id) => `/dashboard/mda/${id}`} /></Card>
    </div>
  );
}
