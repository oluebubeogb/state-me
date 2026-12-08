import Link from "next/link";
import { ArrowRight, CalendarDays, CalendarRange, Download, FileText, BookOpenCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { IconChip, type Tone } from "./ui";
import { initials, type Leader } from "@/lib/office";
import { PERIOD_LABEL, periodLabel, type MeReport, type PeriodType } from "@/lib/me-reports";

export const PERIOD_ICON: Record<PeriodType, { icon: LucideIcon; tone: Tone }> = {
  annual: { icon: BookOpenCheck, tone: "brand" }, quarterly: { icon: CalendarRange, tone: "accent" }, monthly: { icon: CalendarDays, tone: "sky" },
};

/** Round portrait, or initials on a soft background when there is no photo. Photos are shown as uploaded (CSS crop only). */
export function Avatar({ name, photo, size = 64 }: { name: string; photo: string | null; size?: number }) {
  return photo
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={photo} alt={name} width={size} height={size} className="flex-none rounded-full object-cover object-top" style={{ width: size, height: size }} />
    : <span className="tone-brand serif flex flex-none items-center justify-center rounded-full font-semibold" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden>{initials(name)}</span>;
}

export function LeadershipStrip({ leaders, title = "Leadership", eyebrow = "Who is accountable", href = "/about" }: { leaders: Leader[]; title?: string; eyebrow?: string; href?: string }) {
  if (!leaders.length) return null;
  return (
    <div>
      <div className="mb-5 flex items-end justify-between gap-3">
        <div><div className="eyebrow">{eyebrow}</div><div className="serif text-[18px] font-semibold">{title}</div></div>
        <Link href={href} className="hidden items-center gap-1 text-[14px] font-medium text-[var(--brand)] no-underline md:flex">About the office<ArrowRight size={16} /></Link>
      </div>
      <div className="snap -mx-5 px-5 md:mx-0 md:grid md:grid-cols-4 md:gap-5 md:overflow-visible md:px-0">
        {leaders.map((l) => (
          <div key={l.id} className="panel flex w-[72vw] flex-none items-center gap-4 p-4 sm:w-[300px] md:w-auto">
            <Avatar name={l.name} photo={l.photo} size={60} />
            <div className="min-w-0"><div className="serif text-[16.5px] font-semibold leading-snug">{l.name}</div><div className="mt-0.5 text-[13px] leading-snug muted2">{l.title}</div></div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReportCard({ r, meta, compact = false }: { r: MeReport; meta?: string | null; compact?: boolean }) {
  const t = r.periodType as PeriodType;
  const { icon, tone } = PERIOD_ICON[t];
  return (
    <div className="panel panel-lift flex flex-col p-5">
      <div className="flex items-start gap-4">
        <IconChip icon={icon} tone={tone} size={46} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 text-[12.5px] muted2"><span className={`chip2 tone-${tone} min-h-0 px-2 py-0.5 text-[11.5px] font-semibold`}>{PERIOD_LABEL[t]}</span><span>{periodLabel(r)}</span></div>
          <Link href={`/me-reports/${r.slug}`} className="serif mt-1.5 block text-[18px] font-semibold leading-snug text-[var(--ink)] no-underline hover:underline">{r.title}</Link>
        </div>
      </div>
      {!compact && r.summary && <p className="mt-3 line-clamp-3 text-[14px] leading-relaxed ink2">{r.summary}</p>}
      <div className="mt-auto pt-4">
        {meta && <div className="mb-3 text-[12.5px] muted2">{meta}</div>}
        <div className="flex flex-wrap gap-2">
          <Link href={`/me-reports/${r.slug}`} className="btn2 btn2-soft min-h-[38px] px-3.5 text-[13.5px] no-underline"><FileText size={15} />View</Link>
          <a href={`/api/me-reports/${r.slug}/pdf`} className="btn2 btn2-soft min-h-[38px] px-3.5 text-[13.5px] no-underline"><Download size={15} />PDF</a>
        </div>
      </div>
    </div>
  );
}
