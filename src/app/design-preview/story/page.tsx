import Link from "next/link";
import { ArrowRight, BookOpen, Building2, Camera, ClipboardCheck, Clock, FileText, MapPin, MessageSquareText, Quote, Route, ShieldCheck, Sparkles, Target, UserRound } from "lucide-react";
import { PublicChrome } from "@/components/v2/Chrome";
import { IconChip, SectionHead, StoryCard, PreviewBanner } from "@/components/v2/ui";
import BeforeAfter from "@/components/v2/BeforeAfter";
import { IMG, previewProject, previewStories } from "@/components/v2/data";
import { getSettings } from "@/lib/settings";
import { money as fmtMoney, pct } from "@/lib/format";

export default async function StoryPreview() {
  const s = await getSettings();
  const money = (n: number) => fmtMoney(n, s.profile.currency);
  const p = await previewProject();
  const phys = p?.p.physicalProgress ?? 0, contract = Number(p?.p.contractSum ?? 0), paid = p?.paid ?? 0;
  const ex = "/open-data/explore", proj = p ? `/open-data/projects/${p.p.id}` : "#";
  const place = p?.ward || p?.lga || "";
  const stories = previewStories([p?.lga ?? "", place, place, place]);
  const gallery = [[IMG.roadBefore, "June 2025: the same stretch after a storm"], [IMG.roadDuring, "April 2026: base course and drains"], [IMG.officer, "An officer photographs a finished culvert"], [IMG.roadAfter, "November 2026: the paved road"], [IMG.trader, "Grace at her stall on the new kerb"]];
  return (
    <>
      <PreviewBanner label="Story page" />
      <PublicChrome name={s.profile.name} unit={s.profile.meUnitName} active="stories">
        <article>
          <header className="mx-auto max-w-[900px] px-5 pt-10 text-center md:pt-20">
            <div className="flex flex-wrap justify-center gap-2"><span className="chip2 tone-amber"><BookOpen size={13} />Before & after</span><span className="chip2 tone-slate"><MapPin size={13} />{place}</span></div>
            <h1 className="display mt-5 text-[40px] md:text-[68px]">The road that brought the market back</h1>
            <p className="serif mx-auto mt-5 max-w-[680px] text-[19px] leading-relaxed ink2 md:text-[23px]">Two rainy seasons of mud cut traders off from their customers. A rebuilt township road changed the morning commute and the evening takings.</p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13.5px] muted2">
              <span className="flex items-center gap-2"><span className="ic tone-brand h-8 w-8 rounded-full"><UserRound size={16} /></span>Amina Y., M&E officer</span>
              <span className="flex items-center gap-1.5"><Clock size={14} />4 min read</span>
              <span className="chip2 tone-green"><ShieldCheck size={13} />Reviewed by the M&E Directorate</span>
            </div>
          </header>

          <figure className="mx-auto mt-10 max-w-[1320px] md:mt-14 md:px-8">
            <div className="aspect-[4/3] overflow-hidden md:aspect-[21/9] md:rounded-[28px]"><img src={IMG.roadAfter} alt="The paved township road with pedestrians and motorbikes" className="img-cover" /></div>
            <figcaption className="mt-3 px-5 text-[13px] muted2 md:px-0"><Camera size={13} className="mr-1 inline" />The rehabilitated road, photographed on a verified site visit in November 2026.</figcaption>
          </figure>

          <div className="mx-auto grid max-w-[1180px] gap-12 px-5 py-12 md:px-8 md:py-16 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="prose2 mx-auto w-full max-w-[680px]">
              <p className="dropcap">For most of the last two years, the stretch of road outside Grace&apos;s stall was more river than road. When it rained, buses stopped at the junction and customers stopped coming. “I would carry tomatoes back home to spoil,” she says.</p>
              <p>Work on the township road began in July 2025. Monitoring officers have visited the site every quarter since, and have now verified <Link href={proj} className="fig">{Math.round(phys)}% of the works</Link> as complete. The contractor has been paid <Link href={`${ex}/projects.paid`} className="fig">{money(paid)}</Link> of a <Link href={`${ex}/projects.contract`} className="fig">{money(contract)}</Link> contract, about {pct(contract ? (paid / contract) * 100 : 0)}, so payment has followed the work rather than run ahead of it.</p>

              <figure className="not-prose my-10 overflow-hidden rounded-[24px] bg-white shadow-[var(--shadow)] md:-mx-10">
                <div className="grid sm:grid-cols-[200px_minmax(0,1fr)]">
                  <img src={IMG.trader} alt="Grace, vegetable trader" className="h-64 w-full object-cover sm:h-full" />
                  <blockquote className="p-6 md:p-8"><Quote size={30} className="text-[var(--accent)]" /><p className="serif mt-2 !text-[24px] !leading-[1.4] !text-[var(--ink)] md:!text-[28px]">In the rains, nobody came. Now the buses stop right here and I sell out before noon.</p><footer className="mt-3 text-[14px] muted2">Grace A., vegetable trader</footer></blockquote>
                </div>
              </figure>

              <p>The biggest change is not the asphalt but the drains. Concrete side drains now carry storm water away from the market, and the two <Link href={`${ex}/reports.count`} className="fig">citizen reports</Link> about flooding on this stretch have both been resolved.</p>

              <div className="not-prose my-10 overflow-hidden rounded-[24px] shadow-[var(--shadow)] md:-mx-10"><BeforeAfter before={IMG.roadBefore} after={IMG.roadAfter} beforeLabel="June 2025" afterLabel="November 2026" ratio="16/10" /></div>

              <p>There is still work to do. The finishing layer, road markings and street lights are due before handover in December, and officers will return to check them. You can follow every payment and milestone on the <Link href={proj} className="fig">project page</Link>.</p>
            </div>

            <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
              <div className="panel p-5">
                <div className="eyebrow mb-3">Key figures</div>
                {([[Route, "green", `${Math.round(phys)}%`, "of works verified on site", proj], [Building2, "accent", money(paid), "paid to the contractor", `${ex}/projects.paid`], [MessageSquareText, "sky", "2 of 2", "flooding reports resolved", `${ex}/reports.count`]] as const).map(([I, t, v, l, h]) => (
                  <Link key={l} href={h} className="flex items-center gap-3 rounded-2xl p-2 hover:bg-black/[.03]"><IconChip icon={I} tone={t} size={40} /><div><div className="serif text-[22px] font-semibold leading-none">{v}</div><div className="mt-1 text-[13px] muted2">{l}</div></div></Link>
                ))}
              </div>
              <div className="panel p-5">
                <div className="eyebrow mb-3">Linked to</div>
                <div className="flex flex-wrap gap-2 text-[13px]">
                  <Link href={proj} className="chip2 tone-brand min-h-[34px]"><Route size={13} />{p?.p.code}</Link>
                  <span className="chip2 tone-sky min-h-[34px]"><Building2 size={13} />{p?.mda.shortName}</span>
                  <span className="chip2 tone-green min-h-[34px]"><MapPin size={13} />{p?.lga}</span>
                  <span className="chip2 tone-violet min-h-[34px]"><Target size={13} />Rural roads in good condition</span>
                </div>
              </div>
              <div className="panel p-5 text-[13.5px]">
                <div className="mb-3 flex items-center gap-2"><IconChip icon={Sparkles} tone="violet" size={30} /><span className="font-semibold">How we know</span></div>
                <ul className="space-y-2.5 ink2">
                  <li className="flex gap-2"><ClipboardCheck size={16} className="mt-0.5 flex-none text-[var(--brand)]" />3 verified site-visit reports</li>
                  <li className="flex gap-2"><MessageSquareText size={16} className="mt-0.5 flex-none text-[var(--brand)]" />2 citizen reports and replies</li>
                  <li className="flex gap-2"><FileText size={16} className="mt-0.5 flex-none text-[var(--brand)]" />Payment certificates (Source: internal document)</li>
                </ul>
                <p className="mt-3 text-[12.5px] muted2">First drafted by AI from these records, then edited and approved by a person.</p>
              </div>
            </aside>
          </div>

          <section className="pb-12">
            <div className="mx-auto mb-5 flex max-w-[1180px] items-center gap-3 px-5 md:px-8"><IconChip icon={Camera} tone="sky" size={36} /><h2 className="serif text-[24px] font-semibold">Gallery</h2><span className="ml-auto text-[13px] muted2">Swipe</span></div>
            <div className="snap-all px-5 md:px-[max(2rem,calc((100vw-1180px)/2+2rem))]">{gallery.map(([src, c]) => <figure key={src} className="w-[80vw] sm:w-[420px]"><div className="aspect-[4/3] overflow-hidden rounded-[22px]"><img src={src} alt={c} className="img-cover" /></div><figcaption className="mt-2 text-[13.5px] ink2">{c}</figcaption></figure>)}</div>
          </section>

          <section className="mx-auto max-w-[1180px] px-5 pb-20 md:px-8">
            <SectionHead icon={BookOpen} tone="amber" eyebrow="Keep reading" title="More stories from the field" action={<Link href="/design-preview/home" className="hidden items-center gap-1 text-[14px] font-medium text-[var(--brand)] md:flex">All stories<ArrowRight size={16} /></Link>} />
            <div className="snap -mx-5 px-5 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:px-0">{stories.slice(1).map((st) => <div key={st.slug} className="w-[80vw] sm:w-[340px] md:w-auto"><StoryCard st={st} href="/design-preview/story" /></div>)}</div>
          </section>
        </article>
      </PublicChrome>
    </>
  );
}
