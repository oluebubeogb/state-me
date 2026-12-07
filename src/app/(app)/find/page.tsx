import { Search } from "lucide-react";
import { requireViewer } from "@/lib/auth";
import { one, type Sp } from "@/lib/page";
import { PageHeader } from "@/components/ui";
import SearchResults from "@/components/v2/SearchResults";

export const metadata = { title: "Search" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const v = await requireViewer();
  const sp = await searchParams;
  return (
    <div className="mx-auto max-w-[1040px]">
      <PageHeader eyebrow="Search" icon={Search} title="Search everything you can see" subtitle="Drafts and internal records in your scope, plus everything published. Private documents only for roles that handle uploads." />
      <SearchResults q={one(sp.q)} type={one(sp.type) || "all"} mode="internal" actor={v.actor} action="/find" />
    </div>
  );
}
