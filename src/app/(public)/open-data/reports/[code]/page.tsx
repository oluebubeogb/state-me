import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { trackReport } from "@/lib/citizen";
import { fmtDateTime } from "@/lib/format";
import { Card, PageHeader, StatusChip, Timeline } from "@/components/ui";
import { History, MessageSquareText } from "lucide-react";

/** Published (moderation-approved) citizen report: no personal details. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { s, lk } = await pageCtx();
  const [r] = await db.select().from(schema.citizenReports).where(and(eq(schema.citizenReports.trackingCode, decodeURIComponent(code).toUpperCase()), eq(schema.citizenReports.moderation, "approved")));
  if (!r) notFound();
  const t = await trackReport(r.trackingCode);
  const photos = await db.select().from(schema.media).where(and(eq(schema.media.ownerType, "citizen_report"), eq(schema.media.ownerId, r.id)));
  const [proj] = r.projectId ? await db.select().from(schema.projects).where(and(eq(schema.projects.id, r.projectId), eq(schema.projects.lifecycle, "published"))) : [];
  return (
    <div>
      <PageHeader icon={MessageSquareText} tone="violet" crumbs={<nav className="mb-2 text-sm"><Link href="/open-data/explore/reports.count">Citizen reports</Link></nav>} title={r.title} subtitle={<>{r.category} · {r.areaId ? lk.byId.get(r.areaId)?.name : ""} · {r.mdaId ? lk.byId.get(r.mdaId)?.name : "not yet assigned"} · <StatusChip tone="blue">{r.status.replace("_", " ")}</StatusChip></>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card icon={MessageSquareText} tone="violet" className="lg:col-span-2" title="Report"><p className="whitespace-pre-wrap text-sm">{r.descriptionEn || r.description}</p>
          {proj && <p className="mt-2 text-sm">Project: <Link href={`/open-data/projects/${proj.id}`}>{proj.code} · {proj.title}</Link></p>}
          {photos.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{photos.map((m) => <img key={m.id} src={`/api/media/${m.thumbKey ?? m.key}`} alt="" className="h-28 rounded object-cover" />)}</div>}
        </Card>
        <Card icon={History} tone="slate" title="Updates"><Timeline items={(t?.updates ?? []).map((u, i) => ({ key: String(i), when: fmtDateTime(u.createdAt, s.profile.timezone), body: u.note }))} /></Card>
      </div>
    </div>
  );
}
