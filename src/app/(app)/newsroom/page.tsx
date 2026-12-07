import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { BookOpen, PenLine, Plus } from "lucide-react";
import { db, schema } from "@/db";
import { requireViewer } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { listStories } from "@/lib/stories";
import { one, type Sp } from "@/lib/page";
import { LIFECYCLES, LIFECYCLE_LABEL, type Lifecycle } from "@/lib/lifecycle";
import { PageHeader, Notice, Card } from "@/components/ui";
import { StoryCard } from "@/components/v2/ui";
import { draftStoryAction } from "@/app/actions/stories";

export const metadata = { title: "Stories" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const v = await requireViewer();
  const state = (one(sp.state) || "all") as Lifecycle | "all";
  const all = await listStories({ publicOnly: false, limit: 200, actor: v.actor });
  const list = all.filter((x) => state === "all" ? x.lifecycle !== "archived" : x.lifecycle === state);
  const canEdit = can(v.actor, "content.edit");
  const [visits, reports, files, projects] = canEdit ? await Promise.all([
    db.select({ id: schema.siteVisits.id, at: schema.siteVisits.visitedAt, title: schema.projects.title }).from(schema.siteVisits).innerJoin(schema.projects, sql`${schema.projects.id} = ${schema.siteVisits.projectId}`).where(sql`${schema.siteVisits.status} = 'verified'`).orderBy(desc(schema.siteVisits.visitedAt)).limit(30),
    db.select({ id: schema.citizenReports.id, title: schema.citizenReports.title, code: schema.citizenReports.trackingCode }).from(schema.citizenReports).where(sql`${schema.citizenReports.moderation} = 'approved'`).orderBy(desc(schema.citizenReports.createdAt)).limit(30),
    db.select({ id: schema.sourceFiles.id, name: schema.sourceFiles.filename }).from(schema.sourceFiles).where(sql`${schema.sourceFiles.fileType} in ('pdf','docx')`).orderBy(desc(schema.sourceFiles.createdAt)).limit(30),
    db.select({ id: schema.projects.id, code: schema.projects.code, title: schema.projects.title }).from(schema.projects).where(sql`${schema.projects.lifecycle} <> 'trashed'`).orderBy(schema.projects.code).limit(200),
  ]) : [[], [], [], []];
  const q = (st: string) => `/newsroom?state=${st}`;
  return (
    <div>
      <PageHeader eyebrow="Content" icon={BookOpen} tone="amber" title="Stories" subtitle="Impact stories, residents' voices and before-and-after features for the public site. Drafts are private until the M&E directorate publishes them."
        actions={canEdit && <Link href="/newsroom/new" className="btn-primary btn-sm"><Plus size={15} />New story</Link>} />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      <div className="snap mb-5 pb-1 md:flex-wrap" style={{ gap: 8 }}>
        {(["all", ...LIFECYCLES] as const).map((l) => <Link key={l} href={q(l)} className={`chip2 min-h-[38px] px-3.5 no-underline ${l === state ? "bg-[var(--ink)] text-white" : "tone-slate"}`}>{l === "all" ? "All" : LIFECYCLE_LABEL[l]} ({all.filter((x) => (l === "all" ? x.lifecycle !== "archived" : x.lifecycle === l)).length})</Link>)}
      </div>
      {canEdit && (
        <Card className="mb-6" title="Draft a story from a record" icon={PenLine} tone="violet" sub="Rules write a first draft from the record; when AI is configured it improves the wording. Numbers stay live figures and the draft always waits for a person.">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {([["site_visit", "Verified site visit", visits.map((x) => [x.id, `${x.at.toISOString().slice(0, 10)} · ${x.title}`])], ["project", "Project (before & after)", projects.map((x) => [x.id, `${x.code} · ${x.title}`])], ["citizen_report", "Approved citizen report", reports.map((x) => [x.id, `${x.code} · ${x.title}`])], ["source_file", "Uploaded document", files.map((x) => [x.id, x.name])]] as const).map(([t, label, opts]) => (
              <form key={t} action={draftStoryAction} className="rounded-2xl bg-[var(--brand-mist)] p-3">
                <input type="hidden" name="fromType" value={t} /><input type="hidden" name="back" value="/newsroom" />
                <label className="label">{label}</label>
                <select name="fromId" className="input" required defaultValue=""><option value="" disabled>Pick one…</option>{opts.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
                <button className="btn-soft btn-sm mt-2 w-full" disabled={!opts.length}>Draft story</button>
              </form>
            ))}
          </div>
        </Card>
      )}
      {!list.length ? <p className="muted2">No stories here yet.</p> : <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{list.map((st) => <StoryCard key={st.id} st={st} href={`/newsroom/${st.id}`} />)}</div>}
    </div>
  );
}
