import Link from "next/link";
import { notFound } from "next/navigation";
import { inArray } from "drizzle-orm";
import { ArrowRight, BookOpen, Building2, Camera, ClipboardCheck, Clock, FileText, MapPin, MessageSquareText, Quote, Route, ShieldCheck, Sparkles, Target, UserRound } from "lucide-react";
import { db, schema } from "@/db";
import { getStory, listStories, STORY_KINDS, type StoryKind } from "@/lib/stories";
import { getSettings } from "@/lib/settings";
import { fmtDate } from "@/lib/format";
import { IconChip, SectionHead, StoryCard } from "@/components/v2/ui";
import BeforeAfter from "@/components/v2/BeforeAfter";
import { FigText, RichBody } from "@/components/v2/blocks";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const d = await getStory((await params).slug, true);
  return { title: d?.st.title ?? "Story", description: d?.st.dek };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const d = await getStory(slug, true);
  if (!d) notFound();
  const { st, hero, before, after, gallery } = d;
  const s = await getSettings();
  const tz = s.profile.timezone;
  const L = st.links;
  const [projects, mdas, areas, inds] = await Promise.all([
    L.projects.length ? db.select().from(schema.projects).where(inArray(schema.projects.id, L.projects)) : [],
    L.mdas.length ? db.select().from(schema.mdas).where(inArray(schema.mdas.id, L.mdas)) : [],
    L.areas.length ? db.select().from(schema.areas).where(inArray(schema.areas.id, L.areas)) : [],
    L.indicators.length ? db.select().from(schema.indicators).where(inArray(schema.indicators.id, L.indicators)) : [],
  ]);
  const pubProjects = projects.filter((p) => p.lifecycle === "published");
  const place = areas[0]?.name ?? "";
  const words = st.body.split(/\s+/).length;
  const more = (await listStories({ publicOnly: true, limit: 4 })).filter((x) => x.id !== st.id).slice(0, 3);
  const proj = pubProjects[0];
  const figures = proj ? [
    [Route, "green", `[[project.progress:${proj.id}]]`, "of works verified on site"],
    [Building2, "accent", `[[project.paid:${proj.id}]]`, "paid to the contractor"],
    [MessageSquareText, "sky", `[[reports.count${proj.areaId ? `?area=${proj.areaId}` : ""}]]`, `citizen reports${place ? ` in ${place}` : ""}`],
  ] as const : [];
  const howWeKnow = st.sources.map((x) => ({ icon: x.type === "site_visit" ? ClipboardCheck : x.type === "citizen_report" ? MessageSquareText : FileText, label: x.type === "source_file" && /internal/i.test(x.label) ? "Source: internal document" : x.label }));
  return (
    <article>
      <header className="mx-auto max-w-[900px] px-5 pt-10 text-center md:pt-20">
        <div className="flex flex-wrap justify-center gap-2"><Link href={`/stories?kind=${st.kind}`} className="chip2 tone-amber no-underline"><BookOpen size={13} />{STORY_KINDS[st.kind as StoryKind]}</Link>{place && <span className="chip2 tone-slate"><MapPin size={13} />{place}</span>}</div>
        <h1 className="display mt-5 text-[40px] md:text-[68px]">{st.title}</h1>
        {st.dek && <p className="serif mx-auto mt-5 max-w-[680px] text-[19px] leading-relaxed ink2 md:text-[23px]">{st.dek}</p>}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13.5px] muted2">
          {st.byline && <span className="flex items-center gap-2"><span className="ic tone-brand h-8 w-8 rounded-full"><UserRound size={16} /></span>{st.byline}</span>}
          <span className="flex items-center gap-1.5"><Clock size={14} />{Math.max(1, Math.round(words / 220))} min read</span>
          {st.publishedAt && <span>{fmtDate(st.publishedAt, tz)}</span>}
          <span className="chip2 tone-green"><ShieldCheck size={13} />Reviewed by the {s.profile.meUnitName}</span>
        </div>
      </header>

      {hero && (
        <figure className="mx-auto mt-10 max-w-[1320px] md:mt-14 md:px-8">
          <div className="aspect-[4/3] overflow-hidden bg-[var(--brand-mist)] md:aspect-[21/9] md:rounded-[28px]"><img src={hero.url} alt={hero.caption} className="img-cover" /></div>
          {hero.caption && <figcaption className="mt-3 px-5 text-[13px] muted2 md:px-0"><Camera size={13} className="mr-1 inline" />{hero.caption}</figcaption>}
        </figure>
      )}

      <div className="mx-auto grid max-w-[1180px] gap-12 px-5 py-12 md:px-8 md:py-16 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="mx-auto w-full max-w-[680px]">
          <RichBody text={st.body} publicOnly />
          {st.quotes.map((q, i) => (
            <figure key={i} className="my-10 overflow-hidden rounded-[24px] bg-white shadow-[var(--shadow)] md:-mx-10">
              <blockquote className="p-6 md:p-8"><Quote size={30} className="text-[var(--accent)]" /><p className="serif mt-2 text-[24px] leading-[1.4] md:text-[28px]">{q.text}</p><footer className="mt-3 text-[14px] muted2">{q.by}{q.role ? `, ${q.role}` : ""}</footer></blockquote>
            </figure>
          ))}
          {before && after && <div className="my-10 overflow-hidden rounded-[24px] shadow-[var(--shadow)] md:-mx-10"><BeforeAfter before={before.url} after={after.url} beforeLabel="Before" afterLabel="After" ratio="16/10" /></div>}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          {figures.length > 0 && (
            <div className="panel p-5">
              <div className="eyebrow mb-3">Key figures</div>
              {figures.map(([I, t, tok, l]) => <div key={l} className="flex items-center gap-3 rounded-2xl p-2"><IconChip icon={I} tone={t} size={40} /><div><div className="serif text-[22px] font-semibold leading-none"><FigText text={tok} publicOnly /></div><div className="mt-1 text-[13px] muted2">{l}</div></div></div>)}
            </div>
          )}
          {(pubProjects.length + mdas.length + areas.length + inds.length) > 0 && (
            <div className="panel p-5">
              <div className="eyebrow mb-3">Linked to</div>
              <div className="flex flex-wrap gap-2 text-[13px]">
                {pubProjects.map((p) => <Link key={p.id} href={`/open-data/projects/${p.id}`} className="chip2 tone-brand min-h-[34px] no-underline"><Route size={13} />{p.title}</Link>)}
                {mdas.map((m) => <Link key={m.id} href={`/open-data/mdas/${m.id}`} className="chip2 tone-sky min-h-[34px] no-underline"><Building2 size={13} />{m.shortName || m.name}</Link>)}
                {areas.map((a) => <Link key={a.id} href={`/open-data/places/${a.id}`} className="chip2 tone-green min-h-[34px] no-underline"><MapPin size={13} />{a.name}</Link>)}
                {inds.filter((i) => i.published).map((i) => <Link key={i.id} href={`/open-data/indicators/${i.id}`} className="chip2 tone-violet min-h-[34px] no-underline"><Target size={13} />{i.name}</Link>)}
              </div>
            </div>
          )}
          {howWeKnow.length > 0 && (
            <div className="panel p-5 text-[13.5px]">
              <div className="mb-3 flex items-center gap-2"><IconChip icon={Sparkles} tone="violet" size={30} /><span className="font-semibold">How we know</span></div>
              <ul className="space-y-2.5 ink2">{howWeKnow.map((h, i) => { const I = h.icon; return <li key={i} className="flex gap-2"><I size={16} className="mt-0.5 flex-none text-[var(--brand)]" />{h.label}</li>; })}</ul>
              <p className="mt-3 text-[12.5px] muted2">{st.source === "ai" ? "First drafted by AI from these records, then edited and approved by a person." : "Written from these records and approved by a person."}</p>
            </div>
          )}
        </aside>
      </div>

      {gallery.length > 0 && (
        <section className="pb-12">
          <div className="mx-auto mb-5 flex max-w-[1180px] items-center gap-3 px-5 md:px-8"><IconChip icon={Camera} tone="sky" size={36} /><h2 className="serif text-[24px] font-semibold">Gallery</h2><span className="ml-auto text-[13px] muted2">Swipe</span></div>
          <div className="snap-all px-5 md:px-[max(2rem,calc((100vw-1180px)/2+2rem))]">{gallery.map((g) => <figure key={g.id} className="w-[80vw] sm:w-[420px]"><div className="aspect-[4/3] overflow-hidden rounded-[22px] bg-[var(--brand-mist)]"><img src={g.url} alt={g.caption} className="img-cover" loading="lazy" /></div>{g.caption && <figcaption className="mt-2 text-[13.5px] ink2">{g.caption}</figcaption>}</figure>)}</div>
        </section>
      )}

      {more.length > 0 && (
        <section className="mx-auto max-w-[1180px] px-5 pb-20 md:px-8">
          <SectionHead icon={BookOpen} tone="amber" eyebrow="Keep reading" title="More stories from the field" action={<Link href="/stories" className="hidden items-center gap-1 text-[14px] font-medium text-[var(--brand)] md:flex">All stories<ArrowRight size={16} /></Link>} />
          <div className="snap -mx-5 px-5 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:px-0">{more.map((x) => <div key={x.id} className="w-[80vw] sm:w-[340px] md:w-auto"><StoryCard st={x} href={`/stories/${x.slug}`} /></div>)}</div>
        </section>
      )}
    </article>
  );
}
