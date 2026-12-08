import Link from "next/link";
import { inSentence } from "@/lib/text";
import { desc, eq, ne } from "drizzle-orm";
import { ArrowRight, Building2, Coins, HardHat, Layers, MapPin, MessageSquareText, PiggyBank, Receipt, Target, TriangleAlert, Wallet, FileText } from "lucide-react";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { explore, measureTotal, type FactOpts } from "@/lib/explore";
import { performance } from "@/lib/budget-math";
import { toQuery, type Filters } from "@/lib/drill";
import { pct, num, fmtDate } from "@/lib/format";
import { listStories } from "@/lib/stories";
import { publicPhotos } from "@/lib/imagery";
import { coverFor } from "@/lib/media-access";
import type { SummaryPage } from "@/lib/summaries";
import { inScope } from "@/lib/rbac";
import { IconChip, StatCard, type Tone } from "./v2/ui";
import { AreaDuo, Ring } from "./v2/charts";
import { PageSummary, StoryRow } from "./v2/blocks";

const RAG = { green: "#12a26b", amber: "#e39a1b", red: "#e0533d", grey: "#b6bfbb" };
const perHundred = (part: number, whole: number, sym: string) => `${sym}${whole ? Math.round((part / whole) * 100) : 0} of every ${sym}100`;

/** Executive / MDA / area dashboard body (staff and public). Every number links into explore with the same filters. */
export default async function Dashboard({ f, base = "/explore", publicMode = false, summary, back }: { f: Filters; base?: string; publicMode?: boolean; summary?: { page: SummaryPage; id?: string }; back?: string }) {
  const { s, lk, v, money } = await pageCtx();
  const actor = publicMode ? null : v?.actor ?? null;
  const o: FactOpts = publicMode ? { publicOnly: true, base: "public" } : { publicOnly: false, base: "internal", actor };
  const bf: Filters = { ...f }; delete bf.status; delete bf.rag;
  const pf: Filters = { ...f }; delete pf.programme; delete pf.econ;
  const rf: Filters = {}; if (f.mda) rf.mda = f.mda; if (f.area) rf.area = f.area; if (f.sector) rf.sector = f.sector;
  const inf: Filters = {}; if (f.mda) inf.mda = f.mda;
  const sym = s.profile.currency.symbol || s.profile.currency.code;
  const fyLabel = lk.fys.find((y) => y.id === f.fy)?.label ?? "all years";
  const [budget, released, spent, nProj, contract, paid, nRep, nInd] = await Promise.all([
    measureTotal("budget.revised", bf, s, lk, o), measureTotal("budget.released", bf, s, lk, o), measureTotal("budget.spent", bf, s, lk, o),
    measureTotal("projects.count", pf, s, lk, o), measureTotal("projects.contract", pf, s, lk, o), measureTotal("projects.paid", pf, s, lk, o),
    measureTotal("reports.count", rf, s, lk, o), measureTotal("indicators.count", inf, s, lk, o),
  ]);
  const perf = performance({ appropriation: budget, revised: budget, released, spent });
  const q = (m: string, x: Filters, by?: string) => `${base}/${m}${toQuery(x, { by })}`;
  const [bySecB, bySecS, byMdaB, byMdaS, relQ, spQ, rag, byArea, indSt, repSt] = await Promise.all([
    explore("budget.revised", bf, s, lk, o, "sector"), explore("budget.spent", bf, s, lk, o, "sector"),
    explore("budget.revised", bf, s, lk, o, "mda"), explore("budget.spent", bf, s, lk, o, "mda"),
    explore("budget.released", bf, s, lk, o, "quarter"), explore("budget.spent", bf, s, lk, o, "quarter"),
    explore("projects.count", pf, s, lk, o, "rag"), explore("projects.count", pf, s, lk, o, "area"),
    explore("indicators.count", inf, s, lk, o, "status"), explore("reports.count", rf, s, lk, o, "status"),
  ]);
  const ragN = (k: string) => rag.groups.find((g) => g.key === k)?.value ?? 0;
  const indN = (k: string) => indSt.groups.find((g) => g.key === k)?.value ?? 0;
  const onTrack = indN("on_track");
  const openRep = repSt.groups.filter((g) => !["resolved", "closed", "rejected"].includes(g.key)).reduce((a, g) => a + g.value, 0);
  const spentBy = (m: Map<string, number>, k: string) => m.get(k) ?? 0;
  const spM = new Map(byMdaS.groups.map((g) => [g.key, g.value])), spS = new Map(bySecS.groups.map((g) => [g.key, g.value]));
  const mdaPerf = byMdaB.groups.filter((g) => g.value > 0).map((g) => ({ id: g.key, name: g.label, budget: g.value, spent: spentBy(spM, g.key), pct: (spentBy(spM, g.key) / g.value) * 100 })).sort((a, b) => b.pct - a.pct);
  const secPerf = bySecB.groups.filter((g) => g.value > 0).map((g) => ({ id: g.key, name: g.label, budget: g.value, spent: spentBy(spS, g.key), pct: (spentBy(spS, g.key) / g.value) * 100 })).sort((a, b) => b.pct - a.pct);
  const quarters = [1, 2, 3, 4].map((n) => ({ q: `Q${n}`, released: relQ.groups.find((g) => g.key === String(n))?.value ?? 0, spent: spQ.groups.find((g) => g.key === String(n))?.value ?? 0 }));
  const perfTone: Tone = (perf.performance ?? 0) >= 60 ? "green" : (perf.performance ?? 0) >= 40 ? "amber" : "red";
  const areaPath = f.area ? lk.areaById.get(f.area)?.path : undefined;
  const [stories, photo, anomalies, brief] = await Promise.all([
    listStories({ publicOnly: publicMode, mdaId: f.mda, areaPath, limit: 3, actor, featuredFirst: true }),
    f.mda ? coverFor("mda", f.mda, publicMode) : f.area ? coverFor("area", f.area, publicMode) : publicPhotos(1).then((x) => x[0]?.url ?? null),
    publicMode ? Promise.resolve([]) : db.select({ a: schema.anomalies, code: schema.projects.code, title: schema.projects.title, mda: schema.projects.mdaId, path: schema.areas.path }).from(schema.anomalies).innerJoin(schema.projects, eq(schema.projects.id, schema.anomalies.projectId)).leftJoin(schema.areas, eq(schema.areas.id, schema.projects.areaId)).where(ne(schema.anomalies.status, "dismissed")).orderBy(desc(schema.anomalies.severity)).limit(60),
    publicMode ? Promise.resolve([]) : db.select().from(schema.narratives).where(eq(schema.narratives.kind, "executive_brief")).orderBy(desc(schema.narratives.createdAt)).limit(1),
  ]);
  const flags = anomalies.filter((x) => (!f.mda || x.mda === f.mda) && (!areaPath || (x.path ?? "").startsWith(areaPath)) && (!actor || inScope(actor, { mdaId: x.mda, areaPath: x.path }))).slice(0, 5);
  const areaLevel = (f.area ? s.areaLevels[(lk.areaById.get(f.area)?.level ?? 0) + 1] ?? s.areaLevels[0] : s.areaLevels[0]);
  const maxArea = Math.max(1, ...byArea.groups.map((g) => g.value));
  const perfList = f.mda ? [] : (f.sector ? mdaPerf : mdaPerf.length > 1 ? mdaPerf : secPerf);
  return (
    <div className="space-y-6 md:space-y-8">
      {summary && (
        <section className="panel overflow-hidden">
          <div className={photo ? "grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]" : ""}>
            {photo && <div className="relative min-h-[220px] bg-[var(--brand-mist)]"><img src={photo} alt="" className="img-cover absolute inset-0" /><span className="chip2 glass absolute bottom-3 left-3 text-[var(--ink)]"><MapPin size={13} />Verified site visit</span></div>}
            <div className="p-6 md:p-9"><PageSummary page={summary.page} id={summary.id} publicOnly={publicMode} actor={actor} back={back} variant="plain" /></div>
          </div>
        </section>
      )}

      <section id="kpis" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 md:gap-5">
        <StatCard icon={PiggyBank} label="Working budget" value={money(budget)} caption={`The full ${fyLabel} plan${f.mda ? "" : " across MDAs"}, after revisions.`} href={q("budget.revised", bf)} />
        <StatCard icon={Coins} tone="accent" label="Released" value={money(released)} caption={`About ${perHundred(released, budget, sym)} budgeted has been released.`} href={q("budget.released", bf)} meter={{ pct: budget ? (released / budget) * 100 : 0, color: "var(--accent)" }} />
        <StatCard icon={Wallet} tone={perfTone} label="Spent" value={money(spent)} caption={`${pct(perf.performance ?? 0)} of the budget has turned into payments so far.`} href={q("budget.spent", bf)} meter={{ pct: perf.performance ?? 0, color: RAG[perfTone === "green" ? "green" : perfTone === "amber" ? "amber" : "red"] }} />
        <StatCard icon={Target} tone={nInd && onTrack / nInd >= 0.6 ? "green" : "amber"} label="Results on track" value={`${num(onTrack)} of ${num(nInd)}`} caption={nInd ? `${num(indN("off_track") + indN("at_risk"))} indicators are at risk or off track; the scorecard shows who owns each.` : "No results indicators in this view yet."} href={q("indicators.count", { ...inf, status: "on_track" })} />
      </section>
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
        {([[HardHat, "brand", "Projects", num(nProj), q("projects.count", pf)], [Receipt, "sky", "Contract sums", money(contract), q("projects.contract", pf)], [Coins, "accent", "Paid to contractors", money(paid), q("projects.paid", pf)], [MessageSquareText, "violet", publicMode ? "Citizen reports" : "Open citizen reports", num(publicMode ? nRep : openRep), q("reports.count", rf, "status")]] as const).map(([I, t, l, val, h]) => (
          <Link key={l} href={h} className="panel panel-lift flex items-center gap-3 p-4"><IconChip icon={I} tone={t} size={38} /><div className="min-w-0"><div className="truncate text-[12.5px] muted2">{l}</div><div className="serif text-[17px] font-semibold leading-tight">{val}</div></div></Link>
        ))}
      </section>

      <section className="grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="panel p-5 md:p-7">
          <div className="flex flex-wrap items-center gap-3"><IconChip icon={Coins} tone="accent" size={34} /><div><h3 className="text-[16px] font-semibold">Releases and spending by quarter</h3><p className="text-[13px] muted2">The gap between the two lines is money released but not yet spent.</p></div><Link href={q("budget.released", bf, "quarter")} className="ml-auto text-[13px] text-[var(--brand)]">Breakdown</Link></div>
          <div className="mt-4"><AreaDuo data={quarters} fmt={money} hrefs={{ released: quarters.map((_, i) => q("budget.released", { ...bf, quarter: String(i + 1) })), spent: quarters.map((_, i) => q("budget.spent", { ...bf, quarter: String(i + 1) })) }} /></div>
          <div className="mt-2 flex gap-5 text-[13px]"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[var(--brand)]" />Released</span><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />Spent</span></div>
        </div>
        <div className="panel p-5 md:p-7">
          <div className="flex items-center gap-3"><IconChip icon={HardHat} size={34} /><h3 className="text-[16px] font-semibold">Project health</h3><Link href={q("projects.count", pf, "rag")} className="ml-auto text-[13px] text-[var(--brand)]">Breakdown</Link></div>
          {nProj ? <div className="mt-4 flex flex-wrap items-center gap-5"><Ring center={num(nProj)} sub="projects" parts={(["green", "amber", "red", "grey"] as const).map((k) => ({ value: ragN(k), color: RAG[k], href: q("projects.count", { ...pf, rag: k }), label: k })).filter((p) => p.value)} size={150} />
            <ul className="min-w-[150px] flex-1 space-y-2.5 text-[14px]">{([["green", "On track", "green"], ["amber", "Slipping", "amber"], ["red", "Off track", "red"], ["grey", "Not rated", "slate"]] as const).filter(([k]) => ragN(k) > 0).map(([k, l, t]) => <li key={k}><Link href={q("projects.count", { ...pf, rag: k })} className="flex items-center gap-2.5"><span className={`ic tone-${t} h-7 w-7`}><span className="h-2 w-2 rounded-full" style={{ background: RAG[k] }} /></span><span className="flex-1">{l}</span><span className="serif font-semibold">{ragN(k)}</span></Link></li>)}</ul>
          </div> : <p className="mt-4 text-[14px] muted2">No projects in this view.</p>}
        </div>
      </section>

      {stories.length > 0 && <StoryRow stories={stories} publicOnly={publicMode} eyebrow="Stories from the field" title="What the numbers look like on site" allHref={publicMode ? "/stories" : "/newsroom"} />}

      <section className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        {perfList.length > 0 ? (
          <div className="panel p-5 md:p-7">
            <div className="mb-4 flex items-center gap-3"><IconChip icon={perfList === secPerf ? Layers : Building2} tone="sky" size={34} /><div><h3 className="text-[16px] font-semibold">Budget performance by {perfList === secPerf ? "sector" : "MDA"}</h3><p className="text-[13px] muted2">Share of each budget already spent. Tap a row for its lines.</p></div></div>
            <ul className="divide-y divide-[var(--line)]">{perfList.slice(0, 8).map((m) => { const t = m.pct >= 55 ? "green" : m.pct >= 40 ? "amber" : "red"; return (
              <li key={m.id}><Link href={q("budget.spent", { ...bf, [perfList === secPerf ? "sector" : "mda"]: m.id }, "programme")} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                <IconChip icon={perfList === secPerf ? Layers : Building2} tone="slate" size={34} /><div className="min-w-0 flex-1"><div className="truncate text-[14.5px] font-medium">{m.name}</div><div className="text-[12.5px] muted2">{money(m.spent)} of {money(m.budget)}</div></div>
                <div className="order-last w-full sm:order-none sm:w-40"><div className="bar-track"><div className="bar-fill" style={{ width: `${Math.min(100, m.pct)}%`, background: RAG[t] }} /></div></div>
                <span className={`chip2 tone-${t} w-14 justify-center`}>{Math.round(m.pct)}%</span>
              </Link></li>
            ); })}</ul>
          </div>
        ) : (
          <div className="panel p-5 md:p-7">
            <div className="mb-4 flex items-center gap-3"><IconChip icon={Layers} tone="sky" size={34} /><h3 className="text-[16px] font-semibold">Spending by programme</h3></div>
            <Link href={q("budget.spent", bf, "programme")} className="btn2 btn2-soft w-full text-[14px]">Open the breakdown<ArrowRight size={15} /></Link>
          </div>
        )}
        {!publicMode ? (
          <div className="panel p-5 md:p-7">
            <div className="mb-4 flex items-center gap-3"><IconChip icon={TriangleAlert} tone="amber" size={34} /><h3 className="text-[16px] font-semibold">Needs a decision</h3></div>
            {flags.length ? <ul className="space-y-3">{flags.map((x) => <li key={x.a.id}><Link href={`/projects/${x.a.projectId}`} className="flex gap-3 rounded-2xl p-2 hover:bg-black/[.03]"><IconChip icon={TriangleAlert} tone={x.a.severity === "high" ? "red" : "amber"} size={34} /><div className="min-w-0"><div className="text-[14px] font-medium">{x.code} · {x.title}</div><div className="text-[13px] muted2">{x.a.message.replace(`${x.code}: `, "")}</div></div></Link></li>)}</ul> : <p className="text-[14px] muted2">No open flags in this view.</p>}
            <Link href="/anomalies" className="btn2 btn2-soft mt-4 w-full text-[14px]">All flags<ArrowRight size={15} /></Link>
          </div>
        ) : (
          <div className="panel p-5 md:p-7">
            <div className="mb-4 flex items-center gap-3"><IconChip icon={MessageSquareText} tone="violet" size={34} /><h3 className="text-[16px] font-semibold">Citizen reports</h3></div>
            <ul className="space-y-2.5 text-[14px]">{repSt.groups.map((g) => <li key={g.key}><Link href={q("reports.count", { ...rf, status: g.key })} className="flex items-center gap-2.5"><span className="flex-1 capitalize">{g.label.replace("_", " ")}</span><span className="serif font-semibold">{num(g.value)}</span></Link></li>)}</ul>
            <Link href="/report" className="btn2 btn2-primary mt-4 w-full text-[14px] no-underline">Report an issue<ArrowRight size={15} /></Link>
          </div>
        )}
      </section>

      {byArea.groups.length > 0 && (
        <section className="panel p-5 md:p-7">
          <div className="mb-4 flex items-center gap-3"><IconChip icon={MapPin} tone="green" size={34} /><h3 className="text-[16px] font-semibold">Projects by {inSentence(areaLevel?.label ?? "") ?? "area"}</h3><Link href={q("projects.count", pf, "area")} className="ml-auto text-[13px] text-[var(--brand)]">Breakdown</Link></div>
          <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">{byArea.groups.slice(0, 12).map((g) => <li key={g.key}><Link href={g.key === "__none" ? q("projects.count", { ...pf, area: g.key }) : publicMode ? `/open-data/places/${g.key}` : `/dashboard/area/${g.key}`} className="block"><div className="flex justify-between text-[14px]"><span className="truncate">{g.label}</span><span className="serif font-semibold">{num(g.value)}</span></div><div className="bar-track mt-1"><div className="bar-fill" style={{ width: `${(g.value / maxArea) * 100}%`, background: "var(--brand)" }} /></div></Link></li>)}</ul>
        </section>
      )}

      {brief[0] && (
        <section className="panel p-5 md:p-7">
          <div className="mb-3 flex flex-wrap items-center gap-3"><IconChip icon={FileText} tone="slate" size={34} /><h3 className="text-[16px] font-semibold">Executive brief ({brief[0].period})</h3><span className={`chip2 ${brief[0].lifecycle === "published" ? "tone-green" : "tone-amber"} ml-auto`}>{brief[0].lifecycle === "published" ? "approved" : "draft, awaiting approval"}</span></div>
          <div className="whitespace-pre-line text-[14.5px] leading-relaxed ink2">{brief[0].body}</div>
          <p className="mt-3 text-[12.5px] muted2">Drafted by {brief[0].source === "ai" ? "AI from the figures above" : "rules from the figures above"} on {fmtDate(brief[0].createdAt, s.profile.timezone)}. <Link href={`/reports/${brief[0].id}`}>Review</Link></p>
        </section>
      )}
    </div>
  );
}
