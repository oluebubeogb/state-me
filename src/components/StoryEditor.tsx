import { asc, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { STORY_KINDS, type Story } from "@/lib/stories";
import { pageCtx } from "@/lib/page";
import { projectPhotos } from "@/lib/media-access";
import { scopeOf } from "@/lib/rbac";
import { saveStoryAction } from "@/app/actions/stories";

/** Story form (create and edit). Figures are written as live tokens so they never go stale. */
export default async function StoryEditor({ story }: { story?: Story | null }) {
  const { lk, v } = await pageCtx();
  const sc = scopeOf(v!.actor);
  const projects = (await db.select({ id: schema.projects.id, code: schema.projects.code, title: schema.projects.title, mda: schema.projects.mdaId }).from(schema.projects).where(sql`${schema.projects.lifecycle} <> 'trashed'`).orderBy(asc(schema.projects.code))).filter((p) => !sc.mdaId || p.mda === sc.mdaId);
  const inds = await db.select({ id: schema.indicators.id, code: schema.indicators.code, name: schema.indicators.name }).from(schema.indicators).orderBy(asc(schema.indicators.code));
  const media = story ? await db.select().from(schema.media).where(sql`${schema.media.ownerType} = 'story' and ${schema.media.ownerId} = ${story.id}`) : [];
  const projPhotos = story?.projectId ? await projectPhotos(story.projectId, false) : [];
  const choices = [...media.map((m) => ({ id: m.id, label: `Story photo · ${m.caption || m.filename}` })), ...projPhotos.map((p) => ({ id: p.id, label: `Site visit ${p.takenAt?.toISOString().slice(0, 10) ?? ""} · ${p.caption || "photo"}` }))];
  const L = story?.links ?? { projects: [], mdas: [], areas: [], indicators: [] };
  const q = story?.quotes ?? [];
  const top = lk.areas.filter((a) => a.level <= 1);
  return (
    <form action={saveStoryAction} className="space-y-5">
      {story && <input type="hidden" name="id" value={story.id} />}
      <div className="card space-y-4 p-5">
        <div className="grid gap-4 md:grid-cols-[200px_minmax(0,1fr)]">
          <div><label className="label">Type</label><select name="kind" defaultValue={story?.kind ?? "impact"} className="input">{Object.entries(STORY_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div><label className="label">Title</label><input name="title" required defaultValue={story?.title} className="input" placeholder="The road that brought the market back" /></div>
        </div>
        <div><label className="label">Standfirst (one sentence under the title)</label><input name="dek" defaultValue={story?.dek} className="input" /></div>
        <div>
          <label className="label">Story</label>
          <textarea name="body" rows={14} defaultValue={story?.body} className="input font-serif text-[16px] leading-relaxed" placeholder="Write in short paragraphs separated by a blank line." />
          <p className="mt-1 text-xs muted">Blank line = new paragraph. Start a line with <code>&gt;</code> for a pull quote. Live figures: <code>[[project.progress:&lt;project id&gt;]]</code>, <code>[[project.paid:&lt;id&gt;]]</code>, <code>[[budget.spent?mda=&lt;id&gt;&amp;fy=&lt;id&gt;]]</code>, <code>[[projects.count?rag=red|projects]]</code>. They are filled from the database and link to their breakdown.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div><label className="label">Byline</label><input name="byline" defaultValue={story?.byline ?? ""} className="input" placeholder="M&E officer, name optional" /></div>
          <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" name="featured" defaultChecked={story?.featured} />Feature on the home page (publishers only)</label>
        </div>
      </div>
      <div className="card space-y-3 p-5">
        <div className="font-semibold">Quotes</div>
        <p className="text-xs muted">Only quote people who agreed to be quoted. Use first name and initial, never phone numbers.</p>
        {[0, 1, 2].map((i) => <div key={i} className="grid gap-2 md:grid-cols-[minmax(0,1fr)_180px_160px]"><input name={`q${i}`} defaultValue={q[i]?.text} className="input" placeholder="Quote" /><input name={`qby${i}`} defaultValue={q[i]?.by} className="input" placeholder="Who (e.g. Grace A.)" /><input name={`qrole${i}`} defaultValue={q[i]?.role} className="input" placeholder="Role" /></div>)}
      </div>
      <div className="card space-y-4 p-5">
        <div className="font-semibold">Where it appears</div>
        <div className="grid gap-4 md:grid-cols-3">
          <div><label className="label">Main project</label><select name="projectId" defaultValue={story?.projectId ?? ""} className="input"><option value="">None</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.title}</option>)}</select></div>
          <div><label className="label">MDA</label><select name="mdaId" defaultValue={story?.mdaId ?? ""} className="input"><option value="">From the project</option>{lk.mdas.filter((m) => !sc.mdaId || m.id === sc.mdaId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
          <div><label className="label">Place</label><select name="areaId" defaultValue={story?.areaId ?? ""} className="input"><option value="">From the project</option>{top.map((a) => <option key={a.id} value={a.id}>{a.level ? "— " : ""}{a.name}</option>)}</select></div>
        </div>
        <p className="text-xs muted">The story shows on the home page (when featured), on its project, MDA and place pages and on dashboards. Add more links below (hold Ctrl/Cmd to pick several).</p>
        <div className="grid gap-4 md:grid-cols-4">
          <div><label className="label">Also projects</label><select multiple name="linkProject" defaultValue={L.projects} className="input h-32">{projects.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></div>
          <div><label className="label">Also MDAs</label><select multiple name="linkMda" defaultValue={L.mdas} className="input h-32">{lk.mdas.map((m) => <option key={m.id} value={m.id}>{m.shortName || m.name}</option>)}</select></div>
          <div><label className="label">Also places</label><select multiple name="linkArea" defaultValue={L.areas} className="input h-32">{top.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          <div><label className="label">Results indicators</label><select multiple name="linkIndicator" defaultValue={L.indicators} className="input h-32">{inds.map((i) => <option key={i.id} value={i.id}>{i.code} {i.name}</option>)}</select></div>
        </div>
      </div>
      <div className="card space-y-4 p-5">
        <div className="font-semibold">Pictures</div>
        {story ? (
          <div className="grid gap-4 md:grid-cols-3">
            {(["heroMediaId", "beforeMediaId", "afterMediaId"] as const).map((k) => <div key={k}><label className="label">{k === "heroMediaId" ? "Cover photo" : k === "beforeMediaId" ? "Before photo" : "After photo"}</label><select name={k} defaultValue={story[k] ?? ""} className="input"><option value="">{k === "heroMediaId" ? "Automatic (latest approved site photo)" : "Automatic (first / last visit)"}</option>{choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>)}
          </div>
        ) : <p className="text-sm muted">Save the story first, or add photos now; you can pick the cover and before/after afterwards. Without photos the latest approved site-visit photo of the project is used.</p>}
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_200px]">
          <div><label className="label">Upload photos (JPEG, PNG or WebP)</label><input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple className="input" /></div>
          <div><label className="label">Use as</label><select name="photoRole" className="input"><option value="gallery">Gallery</option><option value="hero">Cover</option><option value="before">Before</option><option value="after">After</option></select></div>
        </div>
        <p className="text-xs muted">Public pages get copies with GPS and camera data removed. Do not upload photos that show faces of children or identify people who have not agreed.</p>
      </div>
      <div className="flex gap-2"><button className="btn-primary">Save draft</button></div>
    </form>
  );
}
