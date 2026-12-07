import { notFound } from "next/navigation";
import Link from "next/link";
import { MapPin } from "lucide-react";
import Dashboard from "@/components/Dashboard";
import { PageHeader, Notice } from "@/components/ui";
import { pageCtx, one, type Sp } from "@/lib/page";
import { levelLabel } from "@/lib/profile";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Sp }) {
  const { id } = await params;
  const sp = await searchParams;
  const { s, lk } = await pageCtx();
  const a = lk.areaById.get(id);
  if (!a) notFound();
  const fy = lk.fys.find((y) => y.isCurrent)?.id;
  return (
    <div>
      <PageHeader eyebrow={`${levelLabel(s.areaLevels, a.level)} view`} icon={MapPin} tone="green" title={a.name} actions={<Link href={`/open-data/places/${id}`} className="btn-soft btn-sm">Public page</Link>} />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      {sp.msg && <div className="mb-3"><Notice tone="ok">{one(sp.msg)}</Notice></div>}
      <Dashboard f={{ area: id, ...(fy ? { fy } : {}) }} summary={{ page: "area", id }} back={`/dashboard/area/${id}`} />
    </div>
  );
}
