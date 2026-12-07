import { BookOpen } from "lucide-react";
import { requireViewer } from "@/lib/auth";
import { PageHeader, Notice } from "@/components/ui";
import StoryEditor from "@/components/StoryEditor";
import { one, type Sp } from "@/lib/page";

export const metadata = { title: "New story" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  await requireViewer("content.edit");
  const sp = await searchParams;
  return (
    <div>
      <PageHeader eyebrow="Stories" icon={BookOpen} tone="amber" title="New story" subtitle="Stories start as drafts. Submit for review when ready; the M&E directorate publishes." />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      <StoryEditor />
    </div>
  );
}
