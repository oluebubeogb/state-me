import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { fmtDate } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import SourceNote from "@/components/SourceNote";
import { Newspaper } from "lucide-react";

/** Any published content item. The source note always uses the public view, so private sources show as "internal document". */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, lk } = await pageCtx();
  const [c] = await db.select().from(schema.contentItems).where(and(eq(schema.contentItems.id, id), eq(schema.contentItems.lifecycle, "published")));
  if (!c) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader icon={Newspaper} tone="slate" crumbs={<nav className="mb-2 text-sm"><Link href="/open-data">Open data</Link></nav>} title={c.title} subtitle={<>{c.kind.replace(/_/g, " ")} · {fmtDate(c.publishedAt, s.profile.timezone)}{c.mdaId ? <> · <Link href={`/open-data/mdas/${c.mdaId}`}>{lk.byId.get(c.mdaId)?.name}</Link></> : null}</>} />
      <Card><div className="whitespace-pre-wrap leading-relaxed">{c.body}</div><div className="mt-4"><SourceNote fileId={c.sourceFileId} sourceRef={c.sourceRef} publicView /></div></Card>
    </div>
  );
}
