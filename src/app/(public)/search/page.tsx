import { one, type Sp } from "@/lib/page";
import SearchResults from "@/components/v2/SearchResults";
import { Search } from "lucide-react";
import { IconChip } from "@/components/v2/ui";

export const metadata = { title: "Search" };
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  return (
    <div className="mx-auto max-w-[980px]">
      <div className="mb-5 flex items-center gap-3"><IconChip icon={Search} tone="brand" size={44} /><h1>Search</h1></div>
      <SearchResults q={one(sp.q)} type={one(sp.type) || "all"} mode="public" actor={null} action="/search" />
    </div>
  );
}
