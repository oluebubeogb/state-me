import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { BookOpen, ExternalLink, Eye, FileText, History, Images } from "lucide-react";
import { db, schema } from "@/db";
import { requireViewer } from "@/lib/auth";
import { getStory } from "@/lib/stories";
import { inScope } from "@/lib/rbac";
import { one, type Sp } from "@/lib/page";
import { fmtDateTime } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { PageHeader, Notice, Card } from "@/components/ui";
import LifecycleActions from "@/components/LifecycleActions";
import StoryEditor from "@/components/StoryEditor";
import { RichBody } from "@/components/v2/blocks";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Sp }) {
  const { id } = await params;
  const sp = await searchParams;
  const v = await requireViewer();
  const d = await getStory(id, false);
  if (!d) notFound();
  const { st, hero } = d;
  const path = st.areaId ? (await db.select({ p: schema.areas.path }).from(schema.areas).where(eq(schema.areas.id, st.areaId)))[0]?.p ?? null : null;
  if (st.lifecycle !== "published" && !inScope(v.actor, { mdaId: st.mdaId, areaPath: path })) notFound();
  const s = await getSettings();
  const history = await db.select({ a: schema.auditLog, who: schema.users.displayName }).from(schema.auditLog).leftJoin(schema.users, eq(schema.users.id, schema.auditLog.actorId)).where(and(eq(schema.auditLog.entityType, "story"), eq(schema.auditLog.entityId, id))).orderBy(desc(schema.auditLog.at)).limit(10);
  return (
    <div>
      <PageHeader icon={BookOpen} tone="amber" title={st.title}
        actions={st.lifecycle === "published" ? <Link href={`/stories/${st.slug}`} className="btn-soft btn-sm"><ExternalLink size={14} />Public page</Link> : undefined} />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      {sp.msg && <div className="mb-3"><Notice tone="ok">{one(sp.msg)}</Notice></div>}
      {st.source === "ai" && st.lifecycle === "draft" && <div className="mb-3"><Notice tone="warn">AI wrote the wording of this draft from the linked records. Check every sentence and quote against the sources before submitting. Numbers are live figures from the database.</Notice></div>}
      <div className="mb-5"><LifecycleActions type="story" id={st.id} item={{ lifecycle: st.lifecycle, prevLifecycle: st.prevLifecycle, mdaId: st.mdaId, areaPath: path }} back={`/newsroom/${st.id}`} /></div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <StoryEditor story={st} />
        <div className="space-y-4">
          <Card icon={Eye} tone="sky" title="Preview">
            {hero && <div className="mb-4 aspect-[16/10] overflow-hidden rounded-2xl bg-[var(--brand-mist)]"><img src={hero.url} alt="" className="img-cover" /></div>}
            <div className="serif text-[18px] font-semibold leading-tight">{st.title}</div>
            {st.dek && <p className="mt-2 ink2">{st.dek}</p>}
            <div className="mt-4 text-[15px]"><RichBody text={st.body} publicOnly={false} actor={v.actor} /></div>
          </Card>
          {st.sources.length > 0 && <Card icon={FileText} tone="slate" title="Drafted from"><ul className="space-y-1 text-sm">{st.sources.map((x, i) => <li key={i}>{x.type === "project" ? <Link href={`/projects/${x.id}`}>{x.label}</Link> : x.type === "citizen_report" ? <Link href={`/feedback/${x.id}`}>{x.label}</Link> : x.type === "source_file" ? <Link href={`/ingest/${x.id}`}>{x.label}</Link> : x.label}</li>)}</ul></Card>}
          {d.gallery.length > 0 && <Card icon={Images} tone="sky" title={`Photos (${d.gallery.length})`}><div className="grid grid-cols-3 gap-2">{d.gallery.map((g) => <a key={g.id} href={g.url} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-xl"><img src={g.thumb} alt={g.caption} className="img-cover" /></a>)}</div></Card>}
          <Card icon={History} tone="slate" title="History"><ul className="space-y-1 text-xs">{history.map((h) => <li key={h.a.id}>{fmtDateTime(h.a.at, s.profile.timezone)} · {h.who ?? "system"} · {h.a.action}</li>)}</ul></Card>
        </div>
      </div>
    </div>
  );
}
