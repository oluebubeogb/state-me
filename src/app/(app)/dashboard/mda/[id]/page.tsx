import { notFound } from "next/navigation";
import Link from "next/link";
import { Building2 } from "lucide-react";
import Dashboard from "@/components/Dashboard";
import { PageHeader, Notice } from "@/components/ui";
import { pageCtx, one, type Sp } from "@/lib/page";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Sp }) {
  const { id } = await params;
  const sp = await searchParams;
  const { lk } = await pageCtx();
  const m = lk.mdas.find((x) => x.id === id);
  if (!m) notFound();
  const fy = lk.fys.find((y) => y.isCurrent)?.id;
  return (
    <div>
      <PageHeader eyebrow="MDA dashboard" icon={Building2} tone="sky" title={m.name} subtitle={m.sectorId ? lk.byId.get(m.sectorId)?.name : undefined} actions={<Link href={`/open-data/mdas/${id}`} className="btn-soft btn-sm">Public page</Link>} />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      {sp.msg && <div className="mb-3"><Notice tone="ok">{one(sp.msg)}</Notice></div>}
      <Dashboard f={{ mda: id, ...(fy ? { fy } : {}) }} summary={{ page: "mda", id }} back={`/dashboard/mda/${id}`} />
    </div>
  );
}
