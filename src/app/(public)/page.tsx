import Link from "next/link";
import { inSentence } from "@/lib/text";
import { and, desc, eq } from "drizzle-orm";
import { ArrowRight, FileStack, Camera, Coins, HardHat, MapPin, Megaphone, MessageSquareText, Newspaper, PiggyBank, Search, Sparkles } from "lucide-react";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { measureTotal, projectRows, type FactOpts } from "@/lib/explore";
import { projectRag } from "@/lib/budget-math";
import { toQuery } from "@/lib/drill";
import { num, fmtDate } from "@/lib/format";
import { listStories } from "@/lib/stories";
import { projectCovers } from "@/lib/media-access";
import { heroFor, publicPhotos } from "@/lib/imagery";
import { IconChip, SectionHead, StatCard } from "@/components/v2/ui";
import { PageSummary, StoryRow } from "@/components/v2/blocks";
import { ProjectCard, ragKey } from "@/components/v2/ProjectCard";
import SearchTrigger from "@/components/v2/SearchTrigger";
import { getOffice, officePhoto, listLeaders } from "@/lib/office";
import { latestByType } from "@/lib/me-reports";
import { Avatar, LeadershipStrip, ReportCard } from "@/components/v2/office";
import { photoUrl } from "@/lib/media-access";
import { inArray } from "drizzle-orm";

export const dynamic = "force-dynamic";

const perHundred = (part: number, whole: number, sym: string) => `${sym}${whole ? Math.round((part / whole) * 100) : 0} of every ${sym}100`;

export default async function Home({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const { s, lk, money } = await pageCtx();
  const o: FactOpts = { publicOnly: true, base: "public" };
  const fy = lk.fys.find((y) => y.isCurrent && y.published) ?? lk.fys.filter((y) => y.published).at(-1);
  const f = fy ? { fy: fy.id } : {};
  const ex = "/open-data/explore", q = (m: string, x = {}) => `${ex}/${m}${toQuery(x)}`;
  const sym = s.profile.currency.symbol || s.profile.currency.code;
  const top = s.areaLevels[0];
  const [budget, released, nProj, green, nRep, rows, stories, photos, hero, news] = await Promise.all([
    measureTotal("budget.revised", f, s, lk, o), measureTotal("budget.released", f, s, lk, o), measureTotal("projects.count", {}, s, lk, o), measureTotal("projects.count", { rag: "green" }, s, lk, o), measureTotal("reports.count", {}, s, lk, o),
    projectRows({ publicOnly: true }), listStories({ publicOnly: true, limit: 3, featuredFirst: true }), publicPhotos(8), heroFor("home"),
    db.select().from(schema.contentItems).where(and(eq(schema.contentItems.lifecycle, "published"), eq(schema.contentItems.kind, "news"))).orderBy(desc(schema.contentItems.featured), desc(schema.contentItems.publishedAt)).limit(3),
  ]);
  const [office, leaders, latestReports] = await Promise.all([getOffice(), listLeaders(true), latestByType()]);
  const headPhoto = office.enabled ? await officePhoto(office) : null;
  const coverIds = news.map((n) => n.coverMediaId).filter((x): x is string => !!x);
  const coverMedia = coverIds.length ? await db.select().from(schema.media).where(inArray(schema.media.id, coverIds)) : [];
  const newsCover = new Map(coverMedia.map((m) => [m.id, photoUrl(m, "thumb")]));
  // Projects near you: top-level areas that have published projects.
  const topOf = (p: string | null) => p?.split("/").filter(Boolean)[0] ?? null;
  const areas = lk.areas.filter((a) => a.level === 0).map((a) => ({ a, n: rows.filter((r) => topOf(r.areaPath) === a.id).length })).filter((x) => x.n > 0).sort((x, y) => y.n - x.n);
  const sel = areas.find((x) => x.a.id === one(sp.area))?.a ?? areas[0]?.a;
  const near = rows.filter((r) => sel && topOf(r.areaPath) === sel.id).sort((a, b) => b.physicalProgress - a.physicalProgress).slice(0, 3);
  const covers = await projectCovers(near.map((p) => p.id), true);
  return (
    <>
      {/* Hero */}
      <section className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10">{hero ? <img src={hero.url} alt={hero.caption} className="img-cover" /> : <div className="h-full w-full bg-[linear-gradient(135deg,var(--brand-dark),var(--brand))]" />}<div className="shade-side absolute inset-0" /><div className="shade absolute inset-0 md:hidden" /></div>
        <div className="page-container mx-auto flex min-h-[78vh] max-w-[1240px] flex-col justify-end pb-10 pt-40 md:min-h-[640px] md:justify-center md:pb-16">
          <div className="eyebrow text-white/75">{s.profile.officialName || s.profile.name} · Open monitoring</div>
          <h1 className="display mt-4 max-w-[760px] text-[18px] text-white">{s.profile.tagline || "See where public money goes, and what it changes."}</h1>
          <p className="mt-5 max-w-[560px] text-[17px] leading-relaxed text-white/85">Follow every project from the first photo to the last payment, read what communities say, and tell the {s.profile.meUnitName} what you see.</p>
          <div className="mt-8"><SearchTrigger variant="hero" scope="public" /></div>
          <div className="mt-4 flex flex-wrap gap-2 text-[13px]">
            <Link href="/open-data/map" className="chip2 btn2-ghost min-h-[36px] no-underline"><MapPin size={13} />Projects near me</Link>
            <Link href="/stories" className="chip2 btn2-ghost min-h-[36px] no-underline">Stories from the field</Link>
            <Link href="/open-data" className="chip2 btn2-ghost min-h-[36px] no-underline">Budget and spending</Link>
          </div>
          {hero?.caption && <div className="mt-6 text-[12px] text-white/60"><Camera size={12} className="mr-1 inline" />{hero.caption}</div>}
        </div>
      </section>

      {/* Plain-language summary */}
      <section className="page-container mx-auto max-w-[1240px] py-14 md:py-20"><PageSummary page="home" publicOnly variant="split" /></section>

      {/* Projects near you */}
      {sel && (
        <section className="bg-white py-14 md:py-20">
          <div className="page-container mx-auto max-w-[1240px]">
            <SectionHead icon={MapPin} tone="green" eyebrow="Projects near you" title={`What is being built in your ${top ? inSentence(top.label) : "area"}`} action={<Link href="/open-data/map" className="hidden items-center gap-1 text-[14px] font-medium text-[var(--brand)] md:flex">Open the map<ArrowRight size={16} /></Link>} />
            <div className="snap pb-2 md:mx-0 md:flex-wrap md:px-0" style={{ gap: 8 }}>
              {areas.map(({ a, n }) => <Link key={a.id} href={`/?area=${a.id}#near`} scroll={false} className={`chip2 min-h-[42px] px-4 text-[14px] no-underline ${a.id === sel.id ? "bg-[var(--ink)] text-white" : "tone-slate"}`}><MapPin size={14} />{a.name}<span className="opacity-60">{n}</span></Link>)}
            </div>
            <div id="near" className="snap mt-6 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0">
              {near.map((p) => <ProjectCard key={p.id} href={`/open-data/projects/${p.id}`} title={p.title} img={covers.get(p.id) ?? null} rag={ragKey(projectRag(p, s.rules), p.status)} place={p.areaId ? lk.areaById.get(p.areaId)?.name ?? "" : ""} progress={p.physicalProgress} className="w-[78vw] sm:w-[340px] md:w-auto" />)}
            </div>
            <Link href={`/open-data/places/${sel.id}`} className="mt-6 inline-flex items-center gap-1 text-[14px] font-medium text-[var(--brand)]">Everything in {sel.name}<ArrowRight size={16} /></Link>
          </div>
        </section>
      )}

      {/* Stories */}
      {stories.length > 0 && <div className="page-container mx-auto max-w-[1240px] py-14 md:py-20"><StoryRow stories={stories} publicOnly eyebrow="Stories from the field" title="The people behind the numbers" allHref="/stories" /></div>}

      {/* Photo strip */}
      {photos.length > 0 && (
        <section className="pb-14 md:pb-20">
          <div className="page-container mx-auto mb-5 flex max-w-[1240px] items-center gap-3"><IconChip icon={Camera} tone="sky" size={36} /><div><div className="eyebrow">Seen on site</div><div className="serif text-[18px] font-semibold">Verified photos from monitoring visits</div></div></div>
          <div className="snap-all px-4 sm:px-6 lg:px-[max(2rem,calc((100vw-1240px)/2+2rem))]">
            {photos.map((p) => <Link key={p.id} href={p.href} className="relative block h-[260px] w-[72vw] overflow-hidden rounded-[22px] sm:w-[300px] md:h-[300px] md:w-[380px]"><img src={p.thumb} alt={p.caption} className="img-cover" loading="lazy" /><div className="shade absolute inset-0" /><div className="absolute inset-x-4 bottom-3 text-white"><div className="line-clamp-2 text-[14px] font-medium">{p.caption}</div>{p.place && <div className="text-[12px] text-white/75">{p.place}</div>}</div></Link>)}
          </div>
        </section>
      )}

      {/* Headline figures */}
      <section className="page-container mx-auto max-w-[1240px] pb-14 md:pb-20">
        <SectionHead icon={Coins} eyebrow="Headline figures" title="The money, simply put" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 md:gap-6">
          <StatCard icon={PiggyBank} label={`Budget ${fy?.label ?? ""}`} value={money(budget)} caption="What the government plans to spend on services and projects this year." href={q("budget.revised", f)} />
          <StatCard icon={Coins} tone="accent" label="Released so far" value={money(released)} caption={`${perHundred(released, budget, sym)} budgeted has been released to ministries.`} href={q("budget.released", f)} meter={{ pct: budget ? (released / budget) * 100 : 0, color: "var(--accent)" }} />
          <StatCard icon={HardHat} tone="green" label="Projects tracked" value={num(nProj)} caption={`${num(green)} are on track. Officers visit and photograph each one.`} href={q("projects.count")} />
          <StatCard icon={MessageSquareText} tone="sky" label="Citizen reports" value={num(nRep)} caption="Issues raised by residents; each one gets a tracking code and a reply." href={q("reports.count")} />
        </div>
      </section>

      {/* M&E reports */}
      {latestReports.length > 0 && (
        <section className="bg-white py-12 md:py-16">
          <div className="page-container mx-auto max-w-[1240px]">
            <SectionHead icon={FileStack} tone="brand" eyebrow="M&E reports" title="Annual, quarterly and monthly reports" action={<Link href="/me-reports" className="hidden items-center gap-1 text-[14px] font-medium text-[var(--brand)] md:flex">All reports<ArrowRight size={16} /></Link>} />
            <div className="grid gap-4 md:grid-cols-3 md:gap-6">{latestReports.map((r) => <ReportCard key={r.id} r={r} meta={r.publishedAt ? `Published ${fmtDate(r.publishedAt, s.profile.timezone)}` : null} />)}</div>
            {office.enabled && office.headName && (
              <Link href="/about" className="panel panel-lift mt-6 flex items-center gap-4 p-4 no-underline md:p-5">
                <Avatar name={office.headName} photo={headPhoto} size={56} />
                <div className="min-w-0 flex-1"><div className="text-[13px] muted2">Published by</div><div className="text-[15px] font-semibold text-[var(--ink)]">{office.name}</div><div className="text-[13.5px] ink2">{office.headName}{office.headTitle ? ` · ${office.headTitle}` : ""}</div></div>
                <ArrowRight size={18} className="flex-none text-[var(--brand)]" />
              </Link>
            )}
            <Link href="/me-reports" className="mt-5 inline-flex items-center gap-1 text-[14px] font-medium text-[var(--brand)] md:hidden">All reports<ArrowRight size={16} /></Link>
          </div>
        </section>
      )}

      {news.length > 0 && (
        <section className="page-container mx-auto max-w-[1240px] pb-14 md:pb-20">
          <SectionHead icon={Newspaper} tone="slate" eyebrow="Latest" title="News and headlines" />
          <div className="grid gap-4 md:grid-cols-3">{news.map((n) => <Link key={n.id} href={`/open-data/news/${n.id}`} className="panel panel-lift block overflow-hidden no-underline">{n.coverMediaId && newsCover.get(n.coverMediaId) && <img src={newsCover.get(n.coverMediaId)!} alt="" className="aspect-[16/9] w-full object-cover" loading="lazy" />}<div className="p-5"><div className="text-[12.5px] muted2">{n.featured && <span className="chip2 tone-accent mr-2 min-h-0 px-2 py-0.5 text-[11px]">Featured</span>}{fmtDate(n.publishedAt, s.profile.timezone)}</div><div className="serif mt-1 text-[18px] font-semibold leading-snug">{n.title}</div><p className="mt-2 line-clamp-3 text-[14px] ink2">{n.body}</p></div></Link>)}</div>
        </section>
      )}

      {leaders.length > 0 && <section className="page-container mx-auto max-w-[1240px] pb-14 md:pb-20"><LeadershipStrip leaders={leaders.slice(0, 4)} /></section>}

      {/* Report an issue */}
      <section className="page-container mx-auto max-w-[1240px] pb-16 md:pb-24">
        <div className="relative overflow-hidden rounded-[28px] bg-[var(--brand-dark)] text-white">
          <div className="grid md:grid-cols-[1.1fr_1fr]">
            <div className="p-7 md:p-12">
              <IconChip icon={Megaphone} tone="accent" size={44} />
              <h2 className="serif mt-5 text-[18px] font-semibold leading-tight text-white">Seen a problem? Tell us in two minutes.</h2>
              <ol className="mt-6 space-y-4 text-[15.5px] text-white/85">
                {([[Camera, "Take a photo and say what you saw, in any language."], [MapPin, `Share your location or pick your ${inSentence(s.areaLevels.at(-1)?.label ?? "") ?? "area"}.`], [Search, "Get a tracking code and follow the reply."]] as const).map(([I, t], i) => <li key={i} className="flex items-start gap-3"><span className="ic h-9 w-9 bg-white/12 text-white"><I size={18} /></span><span className="pt-1.5">{t}</span></li>)}
              </ol>
              <div className="mt-8 flex flex-wrap gap-3"><Link href="/report" className="btn2 btn2-light no-underline">Report an issue<ArrowRight size={16} /></Link><Link href="/track" className="btn2 btn2-ghost no-underline">Track a report</Link></div>
              <p className="mt-5 flex items-center gap-1.5 text-[12.5px] text-white/60"><Sparkles size={13} />No account needed. Your name and phone number are never published.</p>
            </div>
            <div className="relative min-h-[240px]">{photos[1] || photos[0] ? <img src={(photos[1] ?? photos[0]).url} alt="" className="img-cover absolute inset-0" /> : <div className="absolute inset-0 bg-[var(--brand)]" />}</div>
          </div>
        </div>
      </section>
    </>
  );
}
