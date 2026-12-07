import Link from "next/link";
import { ArrowRight, BookOpen, Camera, CircleCheck, Coins, Droplets, HardHat, MapPin, Megaphone, MessageSquareText, PiggyBank, Route, Search, Sparkles, ShieldCheck } from "lucide-react";
import { PublicChrome } from "@/components/v2/Chrome";
import { IconChip, SectionHead, StatCard, StoryCard, PreviewBanner } from "@/components/v2/ui";
import SearchTrigger from "@/components/v2/SearchTrigger";
import { IMG, perHundred, previewData, previewStories } from "@/components/v2/data";
import { num } from "@/lib/format";

export default async function HomePreview() {
  const d = await previewData("public");
  const { s, money, q, f } = d;
  const sym = s.profile.currency.symbol || s.profile.currency.code;
  const stories = previewStories(d.lgas.map((l) => l.name));
  const lga = d.lgas[0];
  const nearby = [
    { title: "Township roads rehabilitation", img: IMG.roadAfter, status: "83% built", tone: "green", place: lga?.name },
    { title: "Primary health centre renovation", img: IMG.clinic, status: "Completed", tone: "green", place: lga?.name },
    { title: "Rural feeder road and culverts", img: IMG.officer, status: "Behind schedule", tone: "amber", place: lga?.name },
  ];
  const strip = [[IMG.roadBefore, "Before: the township road in the rains"], [IMG.roadDuring, "During: base course and side drains"], [IMG.roadAfter, "After: paved, drained, busy again"], [IMG.borehole, "A solar borehole serving 3 communities"], [IMG.school, "New classroom block, first term"], [IMG.clinic, "Renovated health centre veranda"], [IMG.officer, "An M&E officer verifying a culvert"]];
  return (
    <>
      <PreviewBanner label="Public home" />
      <PublicChrome name={s.profile.name} unit={s.profile.meUnitName} active="home">
        {/* Hero */}
        <section className="relative isolate overflow-hidden">
          <div className="absolute inset-0 -z-10"><img src={IMG.borehole} alt="Families collecting water at a new solar borehole" className="img-cover" /><div className="shade-side absolute inset-0" /><div className="shade absolute inset-0 md:hidden" /></div>
          <div className="mx-auto flex min-h-[78vh] max-w-[1240px] flex-col justify-end px-5 pb-10 pt-40 md:min-h-[640px] md:justify-center md:px-8 md:pb-16">
            <div className="eyebrow text-white/75">{s.profile.officialName} · Open monitoring</div>
            <h1 className="display mt-4 max-w-[760px] text-[44px] text-white md:text-[76px]">See where public money goes, and what it changes.</h1>
            <p className="mt-5 max-w-[560px] text-[17px] leading-relaxed text-white/85 md:text-[19px]">Follow every project from the first photo to the last payment, read what communities say, and tell us what you see.</p>
            <div className="mt-8"><SearchTrigger variant="hero" /></div>
            <div className="mt-4 flex flex-wrap gap-2 text-[13px]">{["Roads near me", "Is my clinic finished?", "Budget for schools"].map((t) => <span key={t} className="chip2 btn2-ghost min-h-[36px]">{t}</span>)}</div>
            <div className="mt-6 text-[12px] text-white/60"><Camera size={12} className="mr-1 inline" />Photo: verified site visit, {d.lgas[1]?.name}</div>
          </div>
        </section>

        {/* Plain-language summary */}
        <section className="mx-auto max-w-[1240px] px-5 py-14 md:px-8 md:py-20">
          <div className="grid gap-10 md:grid-cols-[1fr_1.35fr] md:gap-16">
            <div>
              <div className="eyebrow">This year in plain words</div>
              <h2 className="serif mt-3 text-[32px] font-semibold leading-tight md:text-[42px]">More money is reaching sites, but a third of projects need attention.</h2>
              <div className="mt-5 flex items-center gap-2 text-[13px] muted2"><ShieldCheck size={15} className="text-[var(--brand)]" />Reviewed and approved by the {s.profile.meUnitName}</div>
            </div>
            <div className="prose2">
              <p>So far in {d.fy?.label}, the government has released <Link className="fig" href={q("budget.released", f)}>{money(d.released)}</Link> of a <Link className="fig" href={q("budget.revised", f)}>{money(d.budget)}</Link> budget, and <Link className="fig" href={q("budget.spent", f)}>{money(d.spent)}</Link> has actually been spent. Put simply, {perHundred(d.released, d.budget, sym)} has been released.</p>
              <p>We are tracking <Link className="fig" href={q("projects.count")}>{num(d.nProj)} projects</Link>. <Link className="fig" href={q("projects.count", { rag: "green" })}>{num(d.ragN("green"))}</Link> are on track, while <Link className="fig" href={q("projects.count", { rag: "red" })}>{num(d.ragN("red"))}</Link> are behind and have been visited by monitoring officers this quarter.</p>
            </div>
          </div>
        </section>

        {/* Projects near you */}
        <section className="bg-white py-14 md:py-20">
          <div className="mx-auto max-w-[1240px] px-5 md:px-8">
            <SectionHead icon={MapPin} tone="green" eyebrow="Projects near you" title={`What is being built in your ${s.areaLevels[0]?.label ?? "area"}`} action={<Link href="/open-data/map" className="hidden items-center gap-1 text-[14px] font-medium text-[var(--brand)] md:flex">Open the map<ArrowRight size={16} /></Link>} />
            <div className="snap -mx-5 px-5 pb-2 md:mx-0 md:flex-wrap md:px-0" style={{ gap: 8 }}>
              {d.lgas.map((l, i) => <button key={l.id} className={`chip2 min-h-[42px] px-4 text-[14px] ${i === 0 ? "bg-[var(--ink)] text-white" : "tone-slate"}`}><MapPin size={14} />{l.name}</button>)}
            </div>
            <div className="snap -mx-5 mt-6 px-5 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0">
              {nearby.map((p) => (
                <Link key={p.title} href="/design-preview/project" className="panel panel-lift group block w-[78vw] overflow-hidden sm:w-[340px] md:w-auto">
                  <div className="relative aspect-[4/3] overflow-hidden"><img src={p.img} alt="" className="img-cover transition duration-500 group-hover:scale-[1.03]" /><span className={`chip2 tone-${p.tone} absolute left-3 top-3`}><CircleCheck size={13} />{p.status}</span></div>
                  <div className="p-5"><h3 className="serif text-[19px] font-semibold leading-snug">{p.title}</h3><div className="mt-2 flex items-center gap-1 text-[13px] muted2"><MapPin size={13} />{p.place}</div></div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Stories */}
        <section className="mx-auto max-w-[1240px] px-5 py-14 md:px-8 md:py-20">
          <SectionHead icon={BookOpen} tone="amber" eyebrow="Stories from the field" title="The people behind the numbers" action={<Link href="/design-preview/story" className="hidden items-center gap-1 text-[14px] font-medium text-[var(--brand)] md:flex">All stories<ArrowRight size={16} /></Link>} />
          <div className="snap -mx-5 px-5 md:mx-0 md:grid md:grid-cols-[1.4fr_1fr_1fr] md:gap-6 md:overflow-visible md:px-0">
            {stories.slice(0, 3).map((st, i) => <div key={st.slug} className="w-[82vw] sm:w-[360px] md:w-auto"><StoryCard st={st} big={i === 0} href="/design-preview/story" /></div>)}
          </div>
        </section>

        {/* Photo strip */}
        <section className="pb-14 md:pb-20">
          <div className="mx-auto mb-5 flex max-w-[1240px] items-center gap-3 px-5 md:px-8"><IconChip icon={Camera} tone="sky" size={36} /><div><div className="eyebrow">Seen on site</div><div className="serif text-[22px] font-semibold md:text-[26px]">Verified photos from monitoring visits</div></div></div>
          <div className="snap-all px-5 md:px-[max(2rem,calc((100vw-1240px)/2+2rem))]">
            {strip.map(([src, cap]) => <figure key={src} className="relative h-[260px] w-[72vw] overflow-hidden rounded-[22px] sm:w-[300px] md:h-[300px] md:w-[380px]"><img src={src} alt={cap} className="img-cover" /><div className="shade absolute inset-0" /><figcaption className="absolute inset-x-4 bottom-3 text-[14px] font-medium text-white">{cap}</figcaption></figure>)}
          </div>
        </section>

        {/* Headline figures */}
        <section className="mx-auto max-w-[1240px] px-5 pb-14 md:px-8 md:pb-20">
          <SectionHead icon={Coins} eyebrow="Headline figures" title="The money, simply put" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 md:gap-6">
            <StatCard icon={PiggyBank} label={`Budget ${d.fy?.label ?? ""}`} value={money(d.budget)} caption="What the government plans to spend on services and projects this year." href={q("budget.revised", f)} />
            <StatCard icon={Coins} tone="accent" label="Released so far" value={money(d.released)} caption={`${perHundred(d.released, d.budget, sym)} budgeted has been released to ministries.`} href={q("budget.released", f)} meter={{ pct: d.budget ? (d.released / d.budget) * 100 : 0, color: "var(--accent)" }} />
            <StatCard icon={HardHat} tone="green" label="Projects tracked" value={num(d.nProj)} caption={`${num(d.ragN("green"))} are on track and every one has photos from a site visit.`} href={q("projects.count")} />
            <StatCard icon={MessageSquareText} tone="sky" label="Citizen reports" value={num(d.nRep)} caption="Issues raised by residents; each one gets a tracking code and a reply." href={q("reports.count")} />
          </div>
        </section>

        {/* Report an issue */}
        <section className="mx-auto max-w-[1240px] px-5 pb-16 md:px-8 md:pb-24">
          <div className="relative overflow-hidden rounded-[28px] bg-[var(--brand-dark)] text-white">
            <div className="grid md:grid-cols-[1.1fr_1fr]">
              <div className="p-7 md:p-12">
                <IconChip icon={Megaphone} tone="accent" size={44} />
                <h2 className="serif mt-5 text-[30px] font-semibold leading-tight text-white md:text-[40px]">Seen a problem? Tell us in two minutes.</h2>
                <ol className="mt-6 space-y-4 text-[15.5px] text-white/85">
                  {[[Camera, "Take a photo and say what you saw, in any language."], [MapPin, "Share your location or pick your ward."], [Search, "Get a tracking code and follow the reply."]].map(([I, t], i) => { const Icon = I as typeof Camera; return <li key={i} className="flex items-start gap-3"><span className="ic h-9 w-9 bg-white/12 text-white"><Icon size={18} /></span><span className="pt-1.5">{t as string}</span></li>; })}
                </ol>
                <div className="mt-8 flex flex-wrap gap-3"><Link href="/report" className="btn2 btn2-light">Report an issue<ArrowRight size={16} /></Link><Link href="/track" className="btn2 btn2-ghost">Track a report</Link></div>
                <p className="mt-5 flex items-center gap-1.5 text-[12.5px] text-white/60"><Sparkles size={13} />No account needed. Your name and phone number are never published.</p>
              </div>
              <div className="relative min-h-[240px]"><img src={IMG.officer} alt="" className="img-cover absolute inset-0" /></div>
            </div>
          </div>
        </section>

        <footer className="bg-white py-10 text-[13px] muted2"><div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-3 px-5 md:px-8"><Droplets size={15} className="text-[var(--brand)]" />{s.profile.name} · {s.profile.meUnitName} · Published data only<span className="ml-auto">Illustrative images are AI-generated for this demo.</span></div></footer>
      </PublicChrome>
    </>
  );
}
