import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { ArrowRight, Building2, CircleCheck, CircleDashed, Coins, HardHat, MapPin, MessageSquareText, Quote, Receipt, CalendarDays, ClipboardCheck } from "lucide-react";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { projectRag, financialProgress } from "@/lib/budget-math";
import { fmtDate } from "@/lib/format";
import { toQuery } from "@/lib/drill";
import { coverFor, projectPhotos, stageTimeline } from "@/lib/media-access";
import { listStories, getStory } from "@/lib/stories";
import { RAG_COLORS } from "@/lib/rag-colors";
import MapView from "@/components/MapView";
import SourceNote from "@/components/SourceNote";
import { IconChip, SectionHead } from "@/components/v2/ui";
import { Ring } from "@/components/v2/charts";
import { PageSummary, ProjectImagery, StoryRow } from "@/components/v2/blocks";
import { RagChip, ragKey } from "@/components/v2/ProjectCard";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, lk, money } = await pageCtx();
  const tz = s.profile.timezone;
  const [p] = await db.select().from(schema.projects).where(and(eq(schema.projects.id, id), eq(schema.projects.lifecycle, "published")));
  if (!p) notFound();
  const [ms, pays, visits, reports, contractor, photos, cover, stories] = await Promise.all([
    db.select().from(schema.milestones).where(eq(schema.milestones.projectId, id)).orderBy(asc(schema.milestones.sortOrder)),
    db.select().from(schema.payments).where(and(eq(schema.payments.projectId, id), eq(schema.payments.status, "paid"))).orderBy(asc(schema.payments.date)),
    db.select().from(schema.siteVisits).where(and(eq(schema.siteVisits.projectId, id), eq(schema.siteVisits.status, "verified"))).orderBy(desc(schema.siteVisits.visitedAt)).limit(6),
    db.select().from(schema.citizenReports).where(and(eq(schema.citizenReports.projectId, id), eq(schema.citizenReports.moderation, "approved"))).orderBy(desc(schema.citizenReports.createdAt)),
    p.contractorId ? db.select().from(schema.contractors).where(eq(schema.contractors.id, p.contractorId)) : Promise.resolve([]),
    projectPhotos(id, true), coverFor("project", id, true), listStories({ publicOnly: true, projectId: id, limit: 3 }),
  ]);
  const paid = pays.reduce((a, x) => a + x.amount, 0);
  const rag = projectRag(p, s.rules);
  const fin = financialProgress(paid, p.contractSum), phys = p.physicalProgress;
  const ex = "/open-data/explore";
  const chain: { id: string; name: string }[] = [];
  const area = p.areaId ? lk.areaById.get(p.areaId) : null;
  (area?.path ?? "").split("/").filter(Boolean).forEach((aid) => { const a = lk.areaById.get(aid); if (a) chain.push({ id: a.id, name: a.name }); });
  const mda = lk.mdas.find((m) => m.id === p.mdaId);
  const lead = stories[0] ? await getStory(stories[0].id, true) : null;
  const leadQuote = lead?.st.quotes[0];
  const tone = (t: string) => (t === "resolved" || t === "closed" ? "green" : t === "rejected" ? "slate" : "amber");
  return (
    <>
      {/* Hero */}
      <section className="relative isolate">
        <div className="absolute inset-0 -z-10">{cover ? <img src={cover} alt="" className="img-cover" /> : <div className="h-full w-full bg-[linear-gradient(135deg,var(--brand-dark),var(--brand))]" />}<div className="shade absolute inset-0" /></div>
        <div className="mx-auto flex min-h-[420px] max-w-[1240px] flex-col justify-end px-5 pb-8 pt-28 md:min-h-[540px] md:px-8 md:pb-12">
          <div className="flex flex-wrap gap-2 text-[13px]">
            {chain.length > 0 && <Link href={`/open-data/places/${chain[0].id}`} className="chip2 glass text-[var(--ink)] no-underline"><MapPin size={13} />{chain.map((c) => c.name).join(" · ")}</Link>}
            {mda && <Link href={`/open-data/mdas/${mda.id}`} className="chip2 glass text-[var(--ink)] no-underline"><Building2 size={13} />{mda.shortName || mda.name}</Link>}
            <RagChip rag={ragKey(rag, p.status)} />
          </div>
          <h1 className="display mt-4 max-w-[900px] text-[36px] text-white md:text-[60px]">{p.title}</h1>
          <p className="mt-3 text-[14px] text-white/75">{p.code} · started {fmtDate(p.startDate, tz)} · due {fmtDate(p.endDate, tz)}{contractor[0] ? ` · ${contractor[0].name}` : ""}</p>
        </div>
      </section>

      {/* Summary + key figures */}
      <section className="mx-auto max-w-[1240px] px-5 py-10 md:px-8 md:py-16">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-14">
          <div>
            <PageSummary page="project" id={id} publicOnly variant="plain" />
            {p.description && <p className="mt-4 text-[16px] leading-relaxed ink2">{p.description}</p>}
            <SourceNote fileId={p.sourceFileId} sourceRef={p.sourceRef} publicView />
          </div>
          <div className="grid grid-cols-2 gap-3 md:gap-4">
            <div className="panel col-span-2 flex items-center gap-5 p-5">
              <Ring center={`${Math.round(phys)}%`} sub="built" size={120} parts={[{ value: phys, color: RAG_COLORS[rag] === RAG_COLORS.grey ? "#12a26b" : RAG_COLORS[rag], href: "#photos", label: "Built" }, { value: Math.max(0, 100 - phys), color: "#eef0ee", href: "#milestones", label: "Remaining" }]} />
              <div><div className="text-[13px] muted2">Physical vs financial</div><div className="mt-1 text-[15px] leading-snug"><b>{Math.round(phys)}%</b> built, <b>{Math.round(fin)}%</b> paid.</div><div className="mt-2 text-[13px] ink2">{fin > phys + 10 ? "Payments are ahead of verified work; the M&E team is watching this." : "Healthy: money follows verified work."}</div></div>
            </div>
            <Link href={`${ex}/projects.contract${toQuery({ mda: p.mdaId })}`} className="panel panel-lift p-4"><IconChip icon={Receipt} size={36} /><div className="mt-3 text-[12.5px] muted2">Contract sum</div><div className="serif text-[22px] font-semibold">{money(p.contractSum)}</div><div className="mt-1 text-[12.5px] ink2">Agreed price for the works.</div></Link>
            <a href="#payments" className="panel panel-lift p-4"><IconChip icon={Coins} tone="accent" size={36} /><div className="mt-3 text-[12.5px] muted2">Paid so far</div><div className="serif text-[22px] font-semibold">{money(paid)}</div><div className="mt-1 text-[12.5px] ink2">{Math.round(fin)} of every 100 in the contract.</div></a>
          </div>
        </div>
      </section>

      {/* Imagery */}
      {photos.length > 0 && (
        <section className="bg-white py-12 md:py-20">
          <div className="mx-auto max-w-[1240px] px-5 md:px-8"><ProjectImagery photos={photos} tz={tz} timeline={stageTimeline(photos)} /></div>
        </section>
      )}

      {/* Story */}
      {lead && (
        <section className="mx-auto max-w-[1240px] px-5 py-12 md:px-8 md:py-20">
          <Link href={`/stories/${lead.st.slug}`} className="panel panel-lift group grid overflow-hidden md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="relative min-h-[300px] bg-[var(--brand-mist)] md:min-h-[440px]">{(lead.hero?.url ?? stories[0].img) && <img src={lead.hero?.url ?? stories[0].img!} alt="" className="img-cover absolute inset-0" />}</div>
            <div className="flex flex-col justify-center p-7 md:p-12">
              <div className="eyebrow">Story · {stories[0].kindLabel}</div>
              {leadQuote ? <><Quote size={34} className="mt-4 text-[var(--accent)]" /><blockquote className="serif mt-2 text-[26px] leading-[1.35] md:text-[34px]">{leadQuote.text}</blockquote><div className="mt-4 text-[14px] muted2">{leadQuote.by}{leadQuote.role ? `, ${leadQuote.role}` : ""}</div></>
                : <><h2 className="serif mt-3 text-[28px] font-semibold leading-tight md:text-[36px]">{lead.st.title}</h2><p className="mt-3 text-[16px] ink2">{lead.st.dek}</p></>}
              <div className="mt-7 inline-flex items-center gap-2 font-semibold text-[var(--brand)]">Read “{lead.st.title}”<ArrowRight size={17} className="transition group-hover:translate-x-1" /></div>
            </div>
          </Link>
          {stories.length > 1 && <div className="mt-10"><StoryRow stories={stories.slice(1)} publicOnly title="More about this project" /></div>}
        </section>
      )}

      {/* Milestones, payments, residents */}
      <section className="mx-auto grid max-w-[1240px] gap-5 px-5 pb-10 md:px-8 lg:grid-cols-2">
        <div className="panel p-5 md:p-7" id="milestones">
          <div className="mb-4 flex items-center gap-3"><IconChip icon={HardHat} size={34} /><h3 className="text-[16px] font-semibold">Milestones</h3></div>
          {!ms.length ? <p className="text-[14px] muted2">No milestones published.</p> : <ul className="space-y-4">{ms.map((m) => { const done = m.progress >= 100; return (
            <li key={m.id} className="flex items-center gap-3"><IconChip icon={done ? CircleCheck : CircleDashed} tone={done ? "green" : "amber"} size={34} /><div className="min-w-0 flex-1"><div className="flex justify-between gap-2 text-[14.5px]"><span className="truncate font-medium">{m.title}</span><span className="num muted2">{Math.round(m.progress)}%</span></div><div className="bar-track mt-1.5"><div className="bar-fill" style={{ width: `${m.progress}%`, background: done ? "#12a26b" : "#e39a1b" }} /></div><div className="mt-1 text-[12.5px] muted2">Due {fmtDate(m.dueDate, tz)} · weight {m.weight}%</div></div></li>
          ); })}</ul>}
        </div>
        <div className="panel p-5 md:p-7">
          <div className="mb-4 flex items-center gap-3"><IconChip icon={MessageSquareText} tone="violet" size={34} /><h3 className="text-[16px] font-semibold">What residents reported</h3><span className="ml-auto text-[13px] muted2">{reports.length}</span></div>
          {!reports.length ? <p className="text-[14px] muted2">No published reports about this project yet.</p> : <ul className="space-y-3">{reports.slice(0, 4).map((r) => <li key={r.id}><Link href={`/open-data/reports/${r.trackingCode}`} className="block rounded-2xl tone-slate p-4 no-underline"><div className="text-[14.5px] font-medium text-[var(--ink)]">“{r.title}”</div><span className={`chip2 tone-${tone(r.status)} mt-2`}>{r.status.replace("_", " ")}</span></Link></li>)}</ul>}
          <Link href={`/report?project=${p.id}`} className="btn2 btn2-primary mt-5 w-full no-underline">Report an issue on this project<ArrowRight size={16} /></Link>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1240px] gap-5 px-5 pb-16 md:px-8 lg:grid-cols-2">
        <div className="panel p-5 md:p-7" id="payments">
          <div className="mb-4 flex items-center gap-3"><IconChip icon={Coins} tone="accent" size={34} /><h3 className="text-[16px] font-semibold">Payments to the contractor</h3></div>
          {!pays.length ? <p className="text-[14px] muted2">No payments published.</p> : <table className="tbl"><thead><tr><th>Certificate</th><th>Date</th><th className="r">Amount</th></tr></thead><tbody>{pays.map((x) => <tr key={x.id}><td>{x.certificateNo}</td><td>{fmtDate(x.date, tz)}</td><td className="r">{money(x.amount)}</td></tr>)}<tr className="font-semibold"><td colSpan={2}>Total paid</td><td className="r">{money(paid)}</td></tr></tbody></table>}
        </div>
        <div className="panel p-5 md:p-7">
          <div className="mb-4 flex items-center gap-3"><IconChip icon={MapPin} tone="green" size={34} /><h3 className="text-[16px] font-semibold">Where it is</h3></div>
          {p.lat != null && p.lng != null ? <MapView height={260} bubbles={[]} center={{ lat: p.lat, lng: p.lng, zoom: 13 }} points={[{ id: p.id, lat: p.lat, lng: p.lng, title: p.title, sub: p.status, color: RAG_COLORS[rag], href: `/open-data/projects/${p.id}`, thumb: photos.at(-1)?.thumb ?? null }]} /> : <p className="text-[14px] muted2">No coordinates recorded.</p>}
          {visits.length > 0 && <div className="mt-5 space-y-3">{visits.slice(0, 3).map((v) => <div key={v.id} className="flex gap-3 text-[14px]"><IconChip icon={ClipboardCheck} tone="brand" size={32} /><div><div className="font-medium"><CalendarDays size={13} className="mr-1 inline" />{fmtDate(v.visitedAt, tz)} · {v.physicalProgress ?? "–"}% observed</div>{v.observations && <p className="ink2">{v.observations}</p>}</div></div>)}</div>}
        </div>
      </section>
    </>
  );
}
