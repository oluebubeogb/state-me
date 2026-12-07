import { notFound } from "next/navigation";
import ExploreView, { measureFromParam } from "@/components/ExploreView";
import { explore } from "@/lib/explore";
import { parseFilters, type By } from "@/lib/drill";
import { pageCtx, one, type Sp } from "@/lib/page";

export default async function Page({ params, searchParams }: { params: Promise<{ measure: string }>; searchParams: Sp }) {
  const m = measureFromParam((await params).measure);
  if (!m) notFound();
  const sp = await searchParams;
  const { s, lk } = await pageCtx();
  const b = await explore(m, parseFilters(sp), s, lk, { publicOnly: true, base: "public" }, (one(sp.by) || undefined) as By | undefined);
  return <ExploreView b={b} base="/open-data/explore" isPublic />;
}
