import Link from "next/link";
import { pageCtx, one, type Sp } from "@/lib/page";
import { requireViewer } from "@/lib/auth";
import { getOffice } from "@/lib/office";
import { Card, PageHeader, Notice } from "@/components/ui";
import MeReportForm from "@/components/MeReportForm";
import { FileStack } from "lucide-react";

export const metadata = { title: "New M&E report" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const v = await requireViewer("content.edit");
  const { lk } = await pageCtx();
  const office = await getOffice();
  return (
    <div>
      <PageHeader icon={FileStack} crumbs={<nav className="mb-2 text-sm"><Link href="/publications">M&amp;E reports</Link></nav>} title="New M&E report" subtitle="Saved as a draft. Submit it for review; the M&E office publishes it." />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      <Card><MeReportForm lk={lk} lockMda={v.actor.role === "mda_officer" ? v.actor.mdaId : null} defaultPublisher={office.enabled ? office.name : ""} /></Card>
    </div>
  );
}
