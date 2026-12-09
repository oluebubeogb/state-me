import Link from "next/link";
import { Map as MapIcon } from "lucide-react";
import MapView from "@/components/MapView";
import FilterBar from "@/components/FilterBar";
import { Card, PageHeader } from "@/components/ui";
import { pageCtx, type Sp } from "@/lib/page";
import { parseFilters, toQuery } from "@/lib/drill";
import { mapData } from "@/lib/map-data";
import { RAG_COLORS } from "@/lib/rag-colors";

export const metadata = { title: "Project map" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const { s, lk, v } = await pageCtx();
  const f = parseFilters(await searchParams);
  const d = await mapData(f, s, lk, { publicOnly: false, actor: v!.actor, base: "/explore", projectBase: "/projects" });
  return (
    <div>
      <PageHeader icon={MapIcon} tone="green" title="Project map" subtitle={<>{d.count} projects. Bubbles show projects per {s.areaLevels[0]?.label}; click one for its breakdown, or zoom in for individual sites.</>} actions={<Link href={`/explore/projects.count${toQuery(f, { by: "area" })}`} className="btn-soft btn-sm">Table view</Link>} />
      <FilterBar f={f} action="/projects/map" show={["mda", "sector", "area", "status"]} />
      <Card><MapView points={d.points} bubbles={d.bubbles} center={s.profile.mapCenter} />
        <div className="mt-2 flex flex-wrap gap-3 text-xs">{Object.entries(RAG_COLORS).map(([k, c]) => <Link key={k} href={`/projects/map${toQuery({ ...f, rag: k })}`} className="inline-flex items-center gap-1 drill"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: c }} />{k === "grey" ? "not rated" : k}</Link>)}</div>
      </Card>
    </div>
  );
}
