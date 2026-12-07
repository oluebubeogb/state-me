import Link from "next/link";
import { BookOpen } from "lucide-react";
import { one, type Sp } from "@/lib/page";
import { listStories, STORY_KINDS, isStoryKind } from "@/lib/stories";
import { getSettings } from "@/lib/settings";
import { IconChip, StoryCard } from "@/components/v2/ui";

export const metadata = { title: "Stories" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const s = await getSettings();
  const kind = one(sp.kind);
  const stories = await listStories({ publicOnly: true, limit: 60, kind: isStoryKind(kind) ? kind : undefined, featuredFirst: true });
  return (
    <div>
      <div className="flex items-center gap-3"><IconChip icon={BookOpen} tone="amber" size={44} /><div><div className="eyebrow">Stories from the field</div><h1 className="mt-1">The people behind the numbers</h1></div></div>
      <p className="mt-3 max-w-[680px] text-[16.5px] leading-relaxed ink2">Impact stories, residents&apos; voices and before-and-after reports from projects the {s.profile.meUnitName} monitors. Every figure in a story is live and links to its source data.</p>
      <div className="snap mt-6 pb-2 md:flex-wrap" style={{ gap: 8 }}>
        <Link href="/stories" className={`chip2 min-h-[40px] px-4 no-underline ${!kind ? "bg-[var(--ink)] text-white" : "tone-slate"}`}>All</Link>
        {Object.entries(STORY_KINDS).map(([k, l]) => <Link key={k} href={`/stories?kind=${k}`} className={`chip2 min-h-[40px] px-4 no-underline ${kind === k ? "bg-[var(--ink)] text-white" : "tone-slate"}`}>{l}</Link>)}
      </div>
      {!stories.length ? <p className="mt-10 muted2">No stories published yet.</p> : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{stories.map((st) => <StoryCard key={st.id} st={st} href={`/stories/${st.slug}`} />)}</div>
      )}
    </div>
  );
}
