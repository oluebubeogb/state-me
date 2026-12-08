import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, Building2, CalendarCheck } from "lucide-react";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { fmtDate } from "@/lib/format";
import { photoUrl } from "@/lib/media-access";
import { getOffice, officePhoto } from "@/lib/office";
import { reportBySlug, periodLong, publishedReports, filterByPeriod, type PeriodType } from "@/lib/me-reports";
import { IconChip } from "@/components/v2/ui";
import { RichBody } from "@/components/v2/blocks";
import { Avatar, PERIOD_ICON, ReportCard } from "@/components/v2/office";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const r = await reportBySlug((await params).slug);
  return { title: r?.title ?? "Report" };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const r = await reportBySlug((await params).slug);
  if (!r) notFound();
  const { s, lk } = await pageCtx();
  const [office, all] = await Promise.all([getOffice(), publishedReports()]);
  const head = office.enabled ? await officePhoto(office) : null;
  const cover = r.coverMediaId ? (await db.select().from(schema.media).where(eq(schema.media.id, r.coverMediaId)))[0] : null;
  const coverUrl = cover ? photoUrl(cover, "public") : null;
  const { icon, tone } = PERIOD_ICON[r.periodType as PeriodType];
  const more = filterByPeriod(all.filter((x) => x.id !== r.id && x.periodType === r.periodType), {}).slice(0, 3);
  return (
    <div className="mx-auto max-w-[920px]">
      <Link href="/me-reports" className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--brand)] no-underline"><ArrowLeft size={16} />All M&amp;E reports</Link>
      <div className="mt-5 flex items-start gap-4">
        <IconChip icon={icon} tone={tone} size={52} />
        <div className="min-w-0">
          <div className="eyebrow">{periodLong(r, s.profile.fiscalYearStartMonth)}</div>
          <h1 className="serif mt-1 text-[18px] font-semibold leading-tight">{r.title}</h1>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] muted2">
            <span className="inline-flex items-center gap-1.5"><CalendarCheck size={15} />Published {fmtDate(r.publishedAt, s.profile.timezone)}</span>
            {r.publisher && <span className="inline-flex items-center gap-1.5"><Building2 size={15} />{r.publisher}</span>}
            {r.mdaId && <Link href={`/open-data/mdas/${r.mdaId}`}>{lk.byId.get(r.mdaId)?.name}</Link>}
          </div>
        </div>
      </div>
      {coverUrl && <div className="mt-7 overflow-hidden rounded-[24px]"><img src={coverUrl} alt={cover?.caption ?? ""} className="aspect-[16/8] w-full object-cover" /></div>}
      {r.summary && <p className="mt-7 text-[16px] leading-relaxed text-[var(--ink)]">{r.summary}</p>}
      {r.highlights.length > 0 && (
        <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {r.highlights.map((h, i) => <div key={i} className="panel p-5"><div className="serif text-[20px] font-semibold text-[var(--brand-dark)]">{h.value}</div><div className="mt-1 text-[14px] ink2">{h.label}</div>{h.note && <div className="mt-1 text-[12.5px] muted2">{h.note}</div>}</div>)}
        </div>
      )}
      <div className="mt-8"><RichBody text={r.body} publicOnly dropcap={false} /></div>
      <div className="mt-8 flex flex-wrap gap-3">
        <a href={`/api/me-reports/${r.slug}/pdf`} className="btn2 btn2-primary no-underline"><Download size={17} />Download PDF</a>
        <Link href="/me-reports" className="btn2 btn2-soft no-underline">More reports</Link>
      </div>
      {office.enabled && office.headName && (
        <div className="panel mt-10 flex items-center gap-4 p-5">
          <Avatar name={office.headName} photo={head} size={56} />
          <div className="min-w-0 text-[14px]"><div className="muted2">Published by</div><div className="serif text-[17px] font-semibold">{office.name}</div><div className="ink2">{office.headName}{office.headTitle ? `, ${office.headTitle}` : ""}</div></div>
          <Link href="/about" className="ml-auto hidden text-[14px] font-medium text-[var(--brand)] no-underline sm:block">About the office</Link>
        </div>
      )}
      {more.length > 0 && <div className="mt-12"><div className="eyebrow mb-3">Earlier reports</div><div className="grid gap-4 md:grid-cols-3">{more.map((x) => <ReportCard key={x.id} r={x} compact />)}</div></div>}
    </div>
  );
}
