import { notFound } from "next/navigation";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { levelLabel } from "@/lib/profile";
import PlacePage from "@/components/v2/PlacePage";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { lk } = await pageCtx();
  return { title: lk.areaById.get((await params).id)?.name ?? "Place" };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, lk } = await pageCtx();
  const a = lk.areaById.get(id);
  if (!a) notFound();
  const parent = a.parentId ? lk.areaById.get(a.parentId) : null;
  const children = lk.areas.filter((x) => x.parentId === id);
  const about = children.length ? (
    <div className="flex flex-wrap gap-2">{children.map((c) => <Link key={c.id} href={`/open-data/places/${c.id}`} className="chip2 tone-slate min-h-[38px] px-3.5 no-underline"><MapPin size={13} />{c.name}</Link>)}</div>
  ) : undefined;
  return <PlacePage kind="area" id={id} title={a.name} eyebrow={`${levelLabel(s.areaLevels, a.level)}${parent ? ` · ${parent.name}` : ""}`} about={about} />;
}
