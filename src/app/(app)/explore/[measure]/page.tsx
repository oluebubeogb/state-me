import { notFound } from "next/navigation";
import ExploreView, { measureFromParam } from "@/components/ExploreView";
import { explore } from "@/lib/explore";
import { parseFilters, type By } from "@/lib/drill";
import { pageCtx, one, type Sp } from "@/lib/page";

export default async function Page({ params, searchParams }: { params: Promise<{ measure: string }>; searchParams: Sp }) {
  const m = measureFromParam((await params).measure);
  if (!m) notFound();
  const sp = await searchParams;
  const { s, lk, v } = await pageCtx();
  const f = parseFilters(sp);
  const b = await explore(m, f, s, lk, { publicOnly: false, base: "internal", actor: v!.actor }, (one(sp.by) || undefined) as By | undefined);
  return <ExploreView b={b} base="/explore" isPublic={false} />;
}
