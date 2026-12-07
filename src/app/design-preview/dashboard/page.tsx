import Link from "next/link";
import { desc, ne, eq } from "drizzle-orm";
import { ArrowRight, BookOpen, Building2, CalendarDays, Coins, HardHat, PiggyBank, Receipt, ShieldCheck, Target, TriangleAlert, Wallet, MessageSquareText, Clock, Sparkles } from "lucide-react";
import { db, schema } from "@/db";
import { StaffChrome } from "@/components/v2/Chrome";
import { IconChip, SectionHead, StatCard, StoryCard, PreviewBanner, type Tone } from "@/components/v2/ui";
import { AreaDuo, Ring } from "@/components/v2/charts";
import { IMG, perHundred, previewData, previewStories } from "@/components/v2/data";
import { num, pct } from "@/lib/format";

const RAG = { green: "#12a26b", amber: "#e39a1b", red: "#e0533d", grey: "#b6bfbb" };

export default async function DashboardPreview() {
  const d = await previewData("internal");
  const { s, money, q, f } = d;
  const sym = s.profile.currency.symbol || s.profile.currency.code;
  const perf = d.budget ? (d.spent / d.budget) * 100 : 0;
  const perfTone: Tone = perf >= 60 ? "green" : perf >= 40 ? "amber" : "red";
  const onTrack = d.indN("on_track");
  const stories = previewStories(d.lgas.map((l) => l.name));
  const anomalies = await db.select({ a: schema.anomalies, code: schema.projects.code, title: schema.projects.title }).from(schema.anomalies).innerJoin(schema.projects, eq(schema.projects.id, schema.anomalies.projectId)).where(ne(schema.anomalies.status, "dismissed")).orderBy(desc(schema.anomalies.severity)).limit(4);
  const best = d.mdaPerf[0], worst = d.mdaPerf.at(-1);
  return (
    <>
      <PreviewBanner label="Executive dashboard" />
      <StaffChrome name={s.profile.name} unit={s.profile.meUnitName} user={`${s.profile.executiveTitle}'s office`} active="overview">
        <div className="mx-auto max-w-[1180px] px-4 pt-6 md:px-10 md:pt-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="eyebrow flex items-center gap-2"><CalendarDays size={13} />Executive overview · {d.fy?.label} · fourth quarter</div>
              <h1 className="display mt-2 text-[34px] md:text-[48px]">The state of delivery</h1>
            </div>
            <div className="flex gap-2"><button className="btn2 btn2-soft min-h-[42px] text-[14px]">All MDAs</button><button className="btn2 btn2-primary min-h-[42px] text-[14px]">Export brief</button></div>
          </div>

          {/* Narrative brief with photo */}
          <section className="panel mt-6 overflow-hidden md:mt-8">
            <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
              <div className="relative min-h-[220px]"><img src={IMG.officer} alt="An M&E officer verifying a culvert" className="img-cover absolute inset-0" /><span className="chip2 glass absolute bottom-3 left-3 text-[var(--ink)]">Verified visit · {d.lgas[2]?.name}</span></div>
              <div className="p-6 md:p-9">
                <div className="flex flex-wrap items-center gap-2"><IconChip icon={Sparkles} tone="violet" size={32} /><span className="text-[13px] font-semibold">The quarter in brief</span><span className="chip2 tone-green ml-auto"><ShieldCheck size={13} />Approved by the M&E Director</span></div>
                <p className="serif mt-4 text-[20px] leading-[1.55] md:text-[23px]">
                  Money is moving faster than work on the ground. We have released <Link href={q("budget.released", f)} className="fig">{money(d.released)}</Link>, {perHundred(d.released, d.budget, sym)} budgeted, yet only <Link href={q("budget.spent", f)} className="fig">{money(d.spent)}</Link> has been spent. {best && <>{best.name} leads at <Link href={q("budget.spent", { ...f, mda: best.id })} className="fig">{pct(best.pct)}</Link></>}{worst && <>, while {worst.name} trails at <Link href={q("budget.spent", { ...f, mda: worst.id })} className="fig">{pct(worst.pct)}</Link></>}. <Link href={q("projects.count", { rag: "red" })} className="fig">{num(d.ragN("red"))} projects</Link> are off track and need a decision this month.
                </p>
                <div className="mt-5 flex flex-wrap gap-3 text-[13px] muted2"><span className="flex items-center gap-1.5"><Clock size={14} />3 min read</span><Link href="/reports" className="flex items-center gap-1 font-medium text-[var(--brand)]">Read the full brief with photos<ArrowRight size={15} /></Link></div>
              </div>
            </div>
          </section>

          {/* KPI cards */}
          <section id="kpis" className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 md:mt-8 md:gap-5">
            <StatCard icon={PiggyBank} label="Working budget" value={money(d.budget)} caption={`The full ${d.fy?.label} plan across all MDAs, after revisions.`} href={q("budget.revised", f)} />
            <StatCard icon={Coins} tone="accent" label="Released" value={money(d.released)} caption={`About ${perHundred(d.released, d.budget, sym)} budgeted has been released.`} href={q("budget.released", f)} meter={{ pct: d.budget ? (d.released / d.budget) * 100 : 0, color: "var(--accent)" }} />
            <StatCard icon={Wallet} tone={perfTone} label="Spent" value={money(d.spent)} caption={`${pct(perf)} of the budget has turned into payments; on a straight line we would be near 100%.`} href={q("budget.spent", f)} meter={{ pct: perf, color: RAG[perfTone === "green" ? "green" : perfTone === "amber" ? "amber" : "red"] }} />
            <StatCard icon={Target} tone={onTrack / Math.max(1, d.nInd) >= 0.6 ? "green" : "red"} label="Results on track" value={`${num(onTrack)} of ${num(d.nInd)}`} caption="Most indicators are at risk or off track; the scorecard shows which MDA owns each one." href={q("indicators.count", { status: "on_track" })} />
          </section>
          <section className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
            {([[HardHat, "brand", "Projects", num(d.nProj), q("projects.count")], [Receipt, "sky", "Contract sums", money(d.contract), q("projects.contract")], [Coins, "accent", "Paid to contractors", money(d.paid), q("projects.paid")], [MessageSquareText, "violet", "Citizen reports", num(d.nRep), q("reports.count", {}, "status")]] as const).map(([I, t, l, v, h]) => (
              <Link key={l} href={h} className="panel panel-lift flex items-center gap-3 p-4"><IconChip icon={I} tone={t} size={38} /><div className="min-w-0"><div className="truncate text-[12.5px] muted2">{l}</div><div className="serif text-[20px] font-semibold leading-tight">{v}</div></div></Link>
            ))}
          </section>

          {/* Visuals */}
          <section className="mt-6 grid gap-5 md:mt-8 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <div className="panel p-5 md:p-7">
              <div className="flex flex-wrap items-center gap-3"><IconChip icon={Coins} tone="accent" size={34} /><div><h3 className="text-[16px] font-semibold">Releases and spending by quarter</h3><p className="text-[13px] muted2">Spending lags releases every quarter; the gap is money sitting with MDAs.</p></div></div>
              <div className="mt-4"><AreaDuo data={d.quarters} fmt={money} hrefs={{ released: d.quarters.map((_, i) => q("budget.released", { ...f, quarter: String(i + 1) })), spent: d.quarters.map((_, i) => q("budget.spent", { ...f, quarter: String(i + 1) })) }} /></div>
              <div className="mt-2 flex gap-5 text-[13px]"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[var(--brand)]" />Released</span><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />Spent</span></div>
            </div>
            <div className="panel p-5 md:p-7">
              <div className="flex items-center gap-3"><IconChip icon={HardHat} size={34} /><h3 className="text-[16px] font-semibold">Project health</h3></div>
              <div className="mt-4 flex items-center gap-5"><Ring center={num(d.nProj)} sub="projects" parts={(["green", "amber", "red", "grey"] as const).map((k) => ({ value: d.ragN(k), color: RAG[k], href: q("projects.count", { rag: k }), label: k })).filter((p) => p.value)} size={150} />
                <ul className="flex-1 space-y-2.5 text-[14px]">{([["green", "On track", "green"], ["amber", "Slipping", "amber"], ["red", "Off track", "red"]] as const).map(([k, l, t]) => <li key={k}><Link href={q("projects.count", { rag: k })} className="flex items-center gap-2.5"><span className={`ic tone-${t} h-7 w-7`}><span className="h-2 w-2 rounded-full" style={{ background: RAG[k] }} /></span><span className="flex-1">{l}</span><span className="serif font-semibold">{d.ragN(k)}</span></Link></li>)}</ul>
              </div>
            </div>
          </section>

          {/* Stories */}
          <section className="mt-12">
            <SectionHead icon={BookOpen} tone="amber" eyebrow="Stories from the field" title="What the numbers look like on site" action={<Link href="/design-preview/story" className="hidden items-center gap-1 text-[14px] font-medium text-[var(--brand)] md:flex">All stories<ArrowRight size={16} /></Link>} />
            <div className="snap -mx-4 px-4 md:mx-0 md:grid md:grid-cols-3 md:gap-5 md:px-0">{stories.slice(0, 3).map((st) => <div key={st.slug} className="w-[80vw] sm:w-[340px] md:w-auto"><StoryCard st={st} href="/design-preview/story" /></div>)}</div>
          </section>

          {/* MDA performance + attention */}
          <section className="mt-12 grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="panel p-5 md:p-7">
              <div className="mb-4 flex items-center gap-3"><IconChip icon={Building2} tone="sky" size={34} /><div><h3 className="text-[16px] font-semibold">Budget performance by MDA</h3><p className="text-[13px] muted2">Share of each MDA&apos;s budget already spent. Tap a row for its lines.</p></div></div>
              <ul className="divide-y divide-[var(--line)]">{d.mdaPerf.slice(0, 7).map((m) => { const t = m.pct >= 55 ? "green" : m.pct >= 40 ? "amber" : "red"; return (
                <li key={m.id}><Link href={q("budget.spent", { ...f, mda: m.id }, "programme")} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                  <IconChip icon={Building2} tone="slate" size={34} /><div className="min-w-0 flex-1"><div className="truncate text-[14.5px] font-medium">{m.name}</div><div className="text-[12.5px] muted2">{money(m.spent)} of {money(m.budget)}</div></div>
                  <div className="order-last w-full sm:order-none sm:w-40"><div className="bar-track"><div className="bar-fill" style={{ width: `${Math.min(100, m.pct)}%`, background: RAG[t] }} /></div></div>
                  <span className={`chip2 tone-${t} w-14 justify-center`}>{Math.round(m.pct)}%</span>
                </Link></li>
              ); })}</ul>
            </div>
            <div className="panel p-5 md:p-7">
              <div className="mb-4 flex items-center gap-3"><IconChip icon={TriangleAlert} tone="amber" size={34} /><h3 className="text-[16px] font-semibold">Needs a decision</h3></div>
              <ul className="space-y-3">{anomalies.map((x) => <li key={x.a.id}><Link href={`/projects/${x.a.projectId}`} className="flex gap-3 rounded-2xl p-2 hover:bg-black/[.03]"><IconChip icon={TriangleAlert} tone={x.a.severity === "high" ? "red" : "amber"} size={34} /><div className="min-w-0"><div className="text-[14px] font-medium">{x.code} · {x.title}</div><div className="text-[13px] muted2">{x.a.message.replace(`${x.code}: `, "")}</div></div></Link></li>)}</ul>
              <Link href="/anomalies" className="btn2 btn2-soft mt-4 w-full text-[14px]">All flags<ArrowRight size={15} /></Link>
            </div>
          </section>
        </div>
      </StaffChrome>
    </>
  );
}
