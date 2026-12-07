import Link from "next/link";
import { ArrowRight, Building2, CalendarDays, Camera, CircleCheck, CircleDashed, Coins, HardHat, MapPin, MessageSquareText, Quote, Receipt, ShieldCheck, Sparkles } from "lucide-react";
import { PublicChrome } from "@/components/v2/Chrome";
import { IconChip, SectionHead, PreviewBanner } from "@/components/v2/ui";
import { Ring } from "@/components/v2/charts";
import BeforeAfter from "@/components/v2/BeforeAfter";
import { IMG, previewProject } from "@/components/v2/data";
import { getSettings } from "@/lib/settings";
import { money as fmtMoney, fmtDate, pct } from "@/lib/format";

export default async function ProjectPreview() {
  const s = await getSettings();
  const money = (n: number) => fmtMoney(n, s.profile.currency);
  const p = await previewProject();
  if (!p) return <div className="p-10">Demo project not found. Run the demo seed.</div>;
  const contract = Number(p.p.contractSum), fin = contract ? (p.paid / contract) * 100 : 0, phys = p.p.physicalProgress;
  const tz = s.profile.timezone;
  const ex = "/open-data/explore";
  const timeline = [
    { stage: "Before", tone: "red", img: IMG.roadBefore, date: p.p.startDate, note: "Laterite surface, ponding after every rain; motorbikes only." },
    { stage: "During", tone: "amber", img: IMG.roadDuring, date: "2026-04-01", note: "Base course compacted; side drains cast on both sides." },
    { stage: "Now", tone: "green", img: IMG.roadAfter, date: "2026-11-28", note: `Asphalt laid on the main stretch; ${Math.round(phys)}% of works verified.` },
  ];
  return (
    <>
      <PreviewBanner label="Project page" />
      <PublicChrome name={s.profile.name} unit={s.profile.meUnitName} active="projects">
        {/* Hero */}
        <section className="relative isolate">
          <div className="absolute inset-0 -z-10"><img src={IMG.roadAfter} alt="" className="img-cover" /><div className="shade absolute inset-0" /></div>
          <div className="mx-auto flex min-h-[460px] max-w-[1240px] flex-col justify-end px-5 pb-8 pt-28 md:min-h-[560px] md:px-8 md:pb-12">
            <div className="flex flex-wrap gap-2 text-[13px]"><span className="chip2 glass text-[var(--ink)]"><MapPin size={13} />{p.chain.join(" · ")}</span><span className="chip2 glass text-[var(--ink)]"><Building2 size={13} />{p.mda.shortName ?? p.mda.name}</span><span className="chip2 tone-green"><CircleCheck size={13} />On track</span></div>
            <h1 className="display mt-4 max-w-[900px] text-[36px] text-white md:text-[60px]">{p.p.title}</h1>
            <p className="mt-3 text-[14px] text-white/75">{p.p.code} · started {fmtDate(p.p.startDate, tz)} · due {fmtDate(p.p.endDate, tz)}</p>
          </div>
        </section>

        {/* Summary + key figures */}
        <section className="mx-auto max-w-[1240px] px-5 py-10 md:px-8 md:py-16">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-14">
            <div>
              <div className="flex items-center gap-2"><IconChip icon={Sparkles} tone="violet" size={30} /><span className="text-[13px] font-semibold">In plain words</span><span className="chip2 tone-green ml-auto text-[12px]"><ShieldCheck size={12} />Human-approved summary</span></div>
              <p className="serif mt-4 text-[22px] leading-[1.5] md:text-[26px]">The township road is nearly finished. Monitoring officers have verified <Link href={`/projects/${p.p.id}`} className="fig">{Math.round(phys)}% of the works</Link> on site, while the contractor has been paid <Link href={`${ex}/projects.paid?project=${p.p.id}`} className="fig">{money(p.paid)}</Link>, about {pct(fin)} of the contract, so payments are behind the work, not ahead of it.</p>
              <p className="mt-4 text-[16px] leading-relaxed ink2">What is left is the finishing layer, road markings and handover. Traders on the route say customers are back since the drains went in; see the story below.</p>
            </div>
            <div className="grid grid-cols-2 gap-3 md:gap-4">
              <div className="panel col-span-2 flex items-center gap-5 p-5"><Ring center={`${Math.round(phys)}%`} sub="built" size={120} parts={[{ value: phys, color: "#12a26b", href: `/projects/${p.p.id}`, label: "Built" }, { value: 100 - phys, color: "#eef0ee", href: `/projects/${p.p.id}`, label: "Remaining" }]} />
                <div><div className="text-[13px] muted2">Physical vs financial</div><div className="mt-1 text-[15px] leading-snug"><b>{Math.round(phys)}%</b> built, <b>{Math.round(fin)}%</b> paid.</div><div className="mt-2 text-[13px] ink2">Healthy: money follows verified work.</div></div></div>
              {([[Receipt, "brand", "Contract sum", money(contract), "Agreed price for the works."], [Coins, "accent", "Paid so far", money(p.paid), `${Math.round(fin)} of every 100 in the contract.`]] as const).map(([I, t, l, v, c]) => (
                <Link key={l} href={`${ex}/projects.contract`} className="panel panel-lift p-4"><IconChip icon={I} tone={t} size={36} /><div className="mt-3 text-[12.5px] muted2">{l}</div><div className="serif text-[22px] font-semibold">{v}</div><div className="mt-1 text-[12.5px] ink2">{c}</div></Link>
              ))}
            </div>
          </div>
        </section>

        {/* Before / after */}
        <section className="bg-white py-12 md:py-20">
          <div className="mx-auto max-w-[1240px] px-5 md:px-8">
            <SectionHead icon={Camera} tone="sky" eyebrow="Before and after" title="Drag to see the change" />
            <div className="-mx-5 overflow-hidden md:mx-0 md:rounded-[24px] md:shadow-[var(--shadow)]"><BeforeAfter before={IMG.roadBefore} after={IMG.roadAfter} beforeLabel={`Before · ${fmtDate(p.p.startDate, tz)}`} afterLabel="Now · 28 Nov 2026" ratio="16/9" start={52} /></div>
            <p className="mt-3 flex items-center gap-1.5 text-[13px] muted2"><ShieldCheck size={14} className="text-[var(--brand)]" />Both photos come from verified site visits. Location data is removed from public copies.</p>

            {/* Timeline */}
            <div className="mt-12 flex items-center gap-3"><IconChip icon={CalendarDays} size={34} /><h3 className="serif text-[22px] font-semibold">Photo timeline</h3></div>
            <div className="snap -mx-5 mt-5 px-5 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:px-0">
              {timeline.map((t, i) => (
                <figure key={t.stage} className="w-[78vw] sm:w-[340px] md:w-auto">
                  <div className="relative aspect-[4/3] overflow-hidden rounded-[20px]"><img src={t.img} alt="" className="img-cover" /><span className={`chip2 tone-${t.tone} absolute left-3 top-3`}>{i + 1} · {t.stage}</span></div>
                  <figcaption className="mt-3"><div className="text-[13px] font-semibold">{fmtDate(t.date, tz)}</div><div className="text-[14px] ink2">{t.note}</div></figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* Story */}
        <section className="mx-auto max-w-[1240px] px-5 py-12 md:px-8 md:py-20">
          <Link href="/design-preview/story" className="panel panel-lift group grid overflow-hidden md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="relative min-h-[320px] md:min-h-[440px]"><img src={IMG.trader} alt="Grace, a vegetable trader on the rebuilt road" className="img-cover absolute inset-0" /></div>
            <div className="flex flex-col justify-center p-7 md:p-12">
              <div className="eyebrow">Story · Before & after</div>
              <Quote size={34} className="mt-4 text-[var(--accent)]" />
              <blockquote className="serif mt-2 text-[26px] leading-[1.35] md:text-[34px]">In the rains, nobody came. Now the buses stop right here and I sell out before noon.</blockquote>
              <div className="mt-4 text-[14px] muted2">Grace A., vegetable trader, {p.ward || p.lga}</div>
              <div className="mt-7 inline-flex items-center gap-2 font-semibold text-[var(--brand)]">Read “The road that brought the market back”<ArrowRight size={17} className="transition group-hover:translate-x-1" /></div>
            </div>
          </Link>
        </section>

        {/* Milestones + payments */}
        <section className="mx-auto grid max-w-[1240px] gap-5 px-5 pb-16 md:px-8 lg:grid-cols-2">
          <div className="panel p-5 md:p-7">
            <div className="mb-4 flex items-center gap-3"><IconChip icon={HardHat} size={34} /><h3 className="text-[16px] font-semibold">Milestones</h3></div>
            <ul className="space-y-4">{p.milestones.map((m) => { const done = m.progress >= 100; return (
              <li key={m.id} className="flex items-center gap-3"><IconChip icon={done ? CircleCheck : CircleDashed} tone={done ? "green" : "amber"} size={34} /><div className="min-w-0 flex-1"><div className="flex justify-between gap-2 text-[14.5px]"><span className="truncate font-medium">{m.title}</span><span className="num muted2">{Math.round(m.progress)}%</span></div><div className="bar-track mt-1.5"><div className="bar-fill" style={{ width: `${m.progress}%`, background: done ? "#12a26b" : "#e39a1b" }} /></div><div className="mt-1 text-[12.5px] muted2">Due {fmtDate(m.dueDate, tz)} · weight {m.weight}%</div></div></li>
            ); })}</ul>
          </div>
          <div className="panel p-5 md:p-7">
            <div className="mb-4 flex items-center gap-3"><IconChip icon={MessageSquareText} tone="violet" size={34} /><h3 className="text-[16px] font-semibold">What residents reported</h3></div>
            <ul className="space-y-3">{[["Drain blocked near the junction", "Resolved in 6 days", "green"], ["Night work noise, please give notice", "Contractor informed", "amber"]].map(([t, st, tone]) => <li key={t} className="rounded-2xl tone-slate p-4"><div className="text-[14.5px] font-medium text-[var(--ink)]">“{t}”</div><span className={`chip2 tone-${tone} mt-2`}>{st}</span></li>)}</ul>
            <Link href="/report" className="btn2 btn2-primary mt-5 w-full">Report an issue on this project<ArrowRight size={16} /></Link>
          </div>
        </section>
      </PublicChrome>
    </>
  );
}
