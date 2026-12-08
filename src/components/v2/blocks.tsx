/** Shared narrative and imagery blocks used across public and staff pages (server components). */
import Link from "next/link";
import { ArrowRight, BookOpen, CalendarDays, Camera, Quote, ShieldCheck, Sparkles, PenLine } from "lucide-react";
import { resolveFigures } from "@/lib/figures";
import { getSummary, splitSummary, type SummaryPage } from "@/lib/summaries";
import { fmtDate } from "@/lib/format";
import { can, type Actor } from "@/lib/rbac";
import type { Photo } from "@/lib/media-access";
import type { StoryCardData } from "@/lib/stories";
import { IconChip, SectionHead, StoryCard } from "./ui";
import BeforeAfter from "./BeforeAfter";
import { draftSummaryAction } from "@/app/actions/stories";

/** One paragraph with live figures rendered as drill-down links. */
export async function FigText({ text, publicOnly, actor }: { text: string; publicOnly: boolean; actor?: Actor | null }) {
  const segs = await resolveFigures(text, { publicOnly, actor });
  return <>{segs.map((s, i) => (s.t === "fig" ? <Link key={i} href={s.href} className="fig" title={s.title}>{s.text}</Link> : <span key={i}>{s.text}</span>))}</>;
}

/** Story body: paragraphs separated by blank lines; "> " lines become pull quotes. */
export async function RichBody({ text, publicOnly, actor, dropcap = true }: { text: string; publicOnly: boolean; actor?: Actor | null; dropcap?: boolean }) {
  const paras = text.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
  return (
    <div className="prose2">
      {paras.map((p, i) => p.startsWith("## ") ? <h3 key={i} className="serif mb-3 mt-9 text-[18px] font-semibold text-[var(--ink)]">{p.slice(3)}</h3>
        : /^[-*] /.test(p) ? <ul key={i} className="mb-5 space-y-2 pl-1">{p.split("\n").map((li, j) => <li key={j} className="flex gap-3 text-[17px] leading-relaxed text-[var(--ink-2)]"><span className="mt-[11px] h-1.5 w-1.5 flex-none rounded-full bg-[var(--brand)]" /><span><FigText text={li.replace(/^[-*] /, "")} publicOnly={publicOnly} actor={actor} /></span></li>)}</ul>
        : p.startsWith(">") ? (
        <blockquote key={i} className="not-prose my-8 rounded-[24px] bg-white p-6 shadow-[var(--shadow)] md:p-8"><Quote size={28} className="text-[var(--accent)]" /><p className="serif mt-2 text-[18px] leading-[1.4]">{p.replace(/^>\s?/gm, "")}</p></blockquote>
      ) : <p key={i} className={i === 0 && dropcap ? "dropcap" : undefined}><FigText text={p} publicOnly={publicOnly} actor={actor} /></p>)}
    </div>
  );
}

/** "In plain words": human-approved summary at the top of a page. Staff see drafts and can draft a new one. */
export async function PageSummary({ page, id = "", publicOnly, actor, back, variant = "light" }: { page: SummaryPage; id?: string; publicOnly: boolean; actor?: Actor | null; back?: string; variant?: "light" | "plain" | "split" }) {
  const n = await getSummary(page, id, publicOnly);
  const canDraft = !publicOnly && can(actor, "content.edit");
  if (!n && !canDraft) return null;
  const { headline, paras } = n ? splitSummary(n.body) : { headline: null, paras: [] };
  if (variant === "split" && n) return (
    <div className="grid gap-8 md:grid-cols-[1fr_1.35fr] md:gap-16">
      <div>
        <div className="eyebrow">In plain words</div>
        {headline && <h2 className="serif mt-3 text-[18px] font-semibold leading-tight">{headline}</h2>}
        {n.lifecycle === "published" ? <div className="mt-5 flex items-center gap-2 text-[13px] muted2"><ShieldCheck size={15} className="text-[var(--brand)]" />Reviewed and approved before publication</div> : <Link href={`/reports/${n.id}`} className="chip2 tone-amber mt-4">{n.lifecycle.replace("_", " ")} · not public yet</Link>}
      </div>
      <div className="prose2">{paras.map((p, i) => <p key={i}><FigText text={p} publicOnly={publicOnly} actor={actor} /></p>)}</div>
    </div>
  );
  return (
    <section className={variant === "light" ? "panel p-5 md:p-7" : ""}>
      <div className="flex flex-wrap items-center gap-2">
        <IconChip icon={Sparkles} tone="violet" size={30} /><span className="text-[13px] font-semibold">In plain words</span>
        {n && n.lifecycle === "published" && <span className="chip2 tone-green ml-auto text-[12px]"><ShieldCheck size={12} />Reviewed and approved</span>}
        {n && n.lifecycle !== "published" && <Link href={`/reports/${n.id}`} className="chip2 tone-amber ml-auto text-[12px]">{n.lifecycle.replace("_", " ")} · not public yet</Link>}
      </div>
      {n ? (
        <>
          {headline && <h2 className="serif mt-3 text-[18px] font-semibold leading-tight">{headline}</h2>}
          <div className="mt-3 space-y-3 text-[16px] leading-relaxed ink2 md:text-[17px]">{paras.map((p, i) => <p key={i}><FigText text={p} publicOnly={publicOnly} actor={actor} /></p>)}</div>
        </>
      ) : <p className="mt-3 text-[14.5px] muted2">No summary yet. Draft one from the live figures; it stays private until someone approves it.</p>}
      {canDraft && (
        <form action={draftSummaryAction} className="mt-4 flex flex-wrap items-center gap-2">
          <input type="hidden" name="page" value={page} /><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back ?? ""} />
          <button className="btn2 btn2-soft min-h-[36px] text-[13px]"><PenLine size={14} />{n ? "Redraft summary" : "Draft summary"}</button>
          {n && <Link href={`/reports/${n.id}`} className="text-[13px] text-[var(--brand)]">Review &amp; publish</Link>}
          <span className="text-[12px] muted2">Uses AI wording when configured; numbers always come from the data.</span>
        </form>
      )}
    </section>
  );
}

export function StoryRow({ stories, publicOnly, title = "Stories from the field", eyebrow = "Stories", allHref, empty }: { stories: StoryCardData[]; publicOnly: boolean; title?: string; eyebrow?: string; allHref?: string; empty?: React.ReactNode }) {
  if (!stories.length) return empty ? <>{empty}</> : null;
  const href = (s: StoryCardData) => (publicOnly ? `/stories/${s.slug}` : `/newsroom/${s.id}`);
  return (
    <section>
      <SectionHead icon={BookOpen} tone="amber" eyebrow={eyebrow} title={title} action={allHref && <Link href={allHref} className="hidden items-center gap-1 text-[14px] font-medium text-[var(--brand)] md:flex">All stories<ArrowRight size={16} /></Link>} />
      <div className={`snap -mx-5 px-5 md:mx-0 md:grid md:gap-6 md:overflow-visible md:px-0 ${stories.length >= 3 ? "md:grid-cols-[1.4fr_1fr_1fr]" : "md:grid-cols-2"}`}>
        {stories.slice(0, 3).map((st, i) => <div key={st.id} className="w-[82vw] sm:w-[360px] md:w-auto"><StoryCard st={{ ...st, lifecycle: publicOnly ? undefined : st.lifecycle }} big={i === 0 && stories.length >= 3} href={href(st)} /></div>)}
      </div>
    </section>
  );
}

/** Before/after slider plus photo timeline and gallery for a project. */
export function ProjectImagery({ photos, tz, timeline, publicNote = true }: { photos: Photo[]; tz: string; timeline: { before: Photo | null; during: Photo[]; after: Photo | null }; publicNote?: boolean }) {
  if (!photos.length) return null;
  const steps = [timeline.before, ...timeline.during.slice(-2), timeline.after].filter((x): x is Photo => !!x);
  return (
    <div id="photos">
      {timeline.before && timeline.after && (
        <>
          <SectionHead icon={Camera} tone="sky" eyebrow="Before and after" title="Drag to see the change" />
          <div className="-mx-5 overflow-hidden md:mx-0 md:rounded-[24px] md:shadow-[var(--shadow)]"><BeforeAfter before={timeline.before.url} after={timeline.after.url} beforeLabel={`Before · ${fmtDate(timeline.before.takenAt, tz)}`} afterLabel={`Now · ${fmtDate(timeline.after.takenAt, tz)}`} ratio="16/9" start={50} /></div>
          {publicNote && <p className="mt-3 flex items-center gap-1.5 text-[13px] muted2"><ShieldCheck size={14} className="text-[var(--brand)]" />Photos come from verified site visits. Location data is removed from public copies.</p>}
        </>
      )}
      {steps.length > 1 && (
        <>
          <div className="mt-12 flex items-center gap-3"><IconChip icon={CalendarDays} size={34} /><h3 className="serif text-[18px] font-semibold">Photo timeline</h3></div>
          <div className={`snap -mx-5 mt-5 px-5 md:mx-0 md:grid md:gap-6 md:px-0 ${steps.length >= 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
            {(steps.length > 3 ? [steps[0], steps[steps.length - 2], steps[steps.length - 1]] : steps).map((t, i, a) => (
              <figure key={t.id} className="w-[78vw] sm:w-[340px] md:w-auto">
                <div className="relative aspect-[4/3] overflow-hidden rounded-[20px] bg-[var(--brand-mist)]"><img src={t.thumb} alt={t.caption} className="img-cover" loading="lazy" /><span className={`chip2 tone-${i === 0 ? "red" : i === a.length - 1 && timeline.after ? "green" : "amber"} absolute left-3 top-3`}>{i + 1} · {i === 0 ? "Before" : i === a.length - 1 && timeline.after ? "Now" : "During"}</span></div>
                <figcaption className="mt-3"><div className="text-[13px] font-semibold">{fmtDate(t.takenAt, tz)}</div>{t.caption && <div className="text-[14px] ink2">{t.caption}</div>}</figcaption>
              </figure>
            ))}
          </div>
        </>
      )}
      {photos.length > 3 && <Gallery photos={photos} className="mt-10" />}
    </div>
  );
}

export function Gallery({ photos, className = "", title = "All photos" }: { photos: { id: string; url: string; thumb: string; caption: string }[]; className?: string; title?: string }) {
  if (!photos.length) return null;
  return (
    <div className={className}>
      <div className="mb-4 flex items-center gap-3"><IconChip icon={Camera} tone="sky" size={34} /><h3 className="serif text-[18px] font-semibold">{title}</h3><span className="ml-auto text-[13px] muted2">{photos.length} photos</span></div>
      <div className="snap-all -mx-5 px-5 md:mx-0 md:px-0">
        {photos.map((p) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="block w-[70vw] sm:w-[300px]"><div className="aspect-[4/3] overflow-hidden rounded-[18px] bg-[var(--brand-mist)]"><img src={p.thumb} alt={p.caption} className="img-cover" loading="lazy" /></div>{p.caption && <div className="mt-2 line-clamp-2 text-[13px] ink2">{p.caption}</div>}</a>)}
      </div>
    </div>
  );
}

/** Full-bleed hero with a photo (or soft brand gradient fallback). */
export function Hero({ img, alt = "", children, tall = false }: { img: string | null; alt?: string; children: React.ReactNode; tall?: boolean }) {
  return (
    <section className="relative isolate overflow-hidden">
      <div className="absolute inset-0 -z-10">{img ? <><img src={img} alt={alt} className="img-cover" /><div className="shade absolute inset-0" /></> : <div className="h-full w-full bg-[linear-gradient(135deg,var(--brand-dark),var(--brand))]" />}</div>
      <div className={`mx-auto flex ${tall ? "min-h-[460px] md:min-h-[560px]" : "min-h-[340px] md:min-h-[420px]"} max-w-[1240px] flex-col justify-end px-5 pb-8 pt-24 md:px-8 md:pb-12`}>{children}</div>
    </section>
  );
}
