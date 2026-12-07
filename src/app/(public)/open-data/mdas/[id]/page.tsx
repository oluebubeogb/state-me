import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { FileText } from "lucide-react";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import PlacePage from "@/components/v2/PlacePage";
import SourceNote from "@/components/SourceNote";
import { IconChip } from "@/components/v2/ui";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { lk } = await pageCtx();
  const m = lk.mdas.find((x) => x.id === id);
  if (!m) notFound();
  const content = await db.select().from(schema.contentItems).where(and(eq(schema.contentItems.mdaId, id), eq(schema.contentItems.lifecycle, "published")));
  const profile = content.find((c) => c.kind === "mda_profile");
  const docs = content.filter((c) => c !== profile);
  const about = (profile || docs.length > 0) ? (
    <div className="grid gap-5 lg:grid-cols-2">
      {profile && <div className="panel p-5 md:p-7"><div className="eyebrow mb-2">About</div><div className="whitespace-pre-wrap text-[15px] leading-relaxed ink2">{profile.body}</div><SourceNote fileId={profile.sourceFileId} sourceRef={profile.sourceRef} publicView /></div>}
      {docs.length > 0 && <div className="panel p-5 md:p-7"><div className="mb-3 flex items-center gap-3"><IconChip icon={FileText} tone="slate" size={34} /><h3 className="text-[16px] font-semibold">Published documents and news</h3></div><ul className="space-y-2 text-[14.5px]">{docs.map((c) => <li key={c.id}><Link href={`/open-data/news/${c.id}`}>{c.title}</Link> <span className="muted2">({c.kind.replace(/_/g, " ")})</span></li>)}</ul></div>}
    </div>
  ) : undefined;
  return <PlacePage kind="mda" id={id} title={m.name} eyebrow={m.shortName || "MDA"} sub={m.sectorId ? lk.byId.get(m.sectorId)?.name : undefined} about={about} />;
}
