import Link from "next/link";
import { FileStack } from "lucide-react";
import { pageCtx, type Sp } from "@/lib/page";
import { fmtDate } from "@/lib/format";
import { getOffice } from "@/lib/office";
import { filterByPeriod, parsePeriodFilter, publishedReports, PERIOD_LABEL, PERIOD_TYPES, MONTHS, type PeriodFilter, type PeriodType } from "@/lib/me-reports";
import { IconChip } from "@/components/v2/ui";
import { PERIOD_ICON, ReportCard } from "@/components/v2/office";
import { Empty } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "M&E reports" };

const href = (f: PeriodFilter) => { const p = new URLSearchParams(); if (f.type) p.set("type", f.type); if (f.year) p.set("year", String(f.year)); if (f.quarter) p.set("quarter", String(f.quarter)); if (f.month) p.set("month", String(f.month)); const q = p.toString(); return `/me-reports${q ? `?${q}` : ""}`; };

export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const { s, lk } = await pageCtx();
  const [all, office] = await Promise.all([publishedReports(), getOffice()]);
  const f = parsePeriodFilter(sp);
  const fsm = s.profile.fiscalYearStartMonth;
  const list = filterByPeriod(all, f, fsm);
  const years = [...new Set(all.map((r) => r.year))].sort((a, b) => b - a);
  const count = (t: PeriodType | "") => filterByPeriod(all, { ...f, type: t, quarter: t === "annual" ? null : f.quarter, month: t === "monthly" || !t ? f.month : null }, fsm).length;
  const chip = (on: boolean) => `chip2 min-h-[40px] px-4 text-[14px] no-underline ${on ? "bg-[var(--ink)] text-white" : "tone-slate"}`;
  const meta = (r: (typeof all)[number]) => [r.publishedAt ? `Published ${fmtDate(r.publishedAt, s.profile.timezone)}` : null, r.mdaId ? lk.byId.get(r.mdaId)?.name : null, r.sectorId ? lk.sectors.find((x) => x.id === r.sectorId)?.name : null].filter(Boolean).join(" · ");
  return (
    <div>
      <div className="flex items-start gap-4">
        <IconChip icon={FileStack} tone="brand" size={52} />
        <div>
          <div className="eyebrow">{office.enabled && office.name ? office.name : s.profile.meUnitName}</div>
          <h1 className="serif mt-1 text-[18px] font-semibold leading-tight">M&amp;E reports</h1>
          <p className="mt-2 max-w-[640px] text-[16px] leading-relaxed ink2">Annual, quarterly and monthly monitoring and evaluation reports: what was planned, what was spent, what was built and what changed. Every report can be read online or downloaded as a PDF.</p>
        </div>
      </div>

      <div className="mt-8 space-y-3">
        <div className="snap -mx-4 px-4 md:mx-0 md:flex-wrap md:px-0" style={{ gap: 8 }} role="tablist" aria-label="Report type">
          <Link href={href({ ...f, type: "" })} className={chip(!f.type)} role="tab" aria-selected={!f.type}>All<span className="opacity-60">{count("")}</span></Link>
          {PERIOD_TYPES.map((t) => { const I = PERIOD_ICON[t].icon; return <Link key={t} href={href({ ...f, type: t, quarter: t === "annual" ? null : f.quarter, month: t === "monthly" ? f.month : null })} className={chip(f.type === t)} role="tab" aria-selected={f.type === t}><I size={15} />{PERIOD_LABEL[t]}<span className="opacity-60">{count(t)}</span></Link>; })}
        </div>
        {years.length > 0 && (
          <div className="snap -mx-4 px-4 md:mx-0 md:flex-wrap md:px-0" style={{ gap: 6 }} aria-label="Year">
            <Link href={href({ ...f, year: null })} className={`chip2 min-h-[34px] px-3 no-underline ${!f.year ? "tone-brand" : "bg-white outline outline-1 outline-[var(--line)]"}`}>Any year</Link>
            {years.map((y) => <Link key={y} href={href({ ...f, year: y })} className={`chip2 min-h-[34px] px-3 no-underline ${f.year === y ? "tone-brand" : "bg-white outline outline-1 outline-[var(--line)]"}`}>{y}</Link>)}
          </div>
        )}
        {f.type !== "annual" && (
          <div className="snap -mx-4 px-4 md:mx-0 md:flex-wrap md:px-0" style={{ gap: 6 }} aria-label="Quarter">
            {[1, 2, 3, 4].map((q) => <Link key={q} href={href({ ...f, quarter: f.quarter === q ? null : q, month: null })} className={`chip2 min-h-[34px] px-3 no-underline ${f.quarter === q ? "tone-accent" : "bg-white outline outline-1 outline-[var(--line)]"}`}>Q{q}</Link>)}
            {(f.type === "monthly" || f.quarter) && MONTHS.map((m, i) => ({ m, i: i + 1 })).filter((x) => !f.quarter || filterByPeriod([{ periodType: "monthly" as const, year: 2000, month: x.i }], { quarter: f.quarter }, fsm).length).map(({ m, i }) => <Link key={m} href={href({ ...f, type: "monthly", month: f.month === i ? null : i })} className={`chip2 min-h-[34px] px-3 no-underline ${f.month === i ? "tone-sky" : "bg-white outline outline-1 outline-[var(--line)]"}`}>{m.slice(0, 3)}</Link>)}
          </div>
        )}
      </div>

      <div className="mt-8">
        {list.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 md:gap-6">{list.map((r) => <ReportCard key={r.id} r={r} meta={meta(r)} />)}</div>
          : <Empty icon={FileStack}>No published reports match these filters. <Link href="/me-reports">Show all reports</Link></Empty>}
      </div>
    </div>
  );
}
