import { one, type Sp } from "@/lib/page";
import SearchResults from "@/components/v2/SearchResults";

export const metadata = { title: "Search" };
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  return (
    <div className="mx-auto max-w-[980px]">
      <h1 className="mb-5">Search</h1>
      <SearchResults q={one(sp.q)} type={one(sp.type) || "all"} mode="public" actor={null} action="/search" />
    </div>
  );
}
