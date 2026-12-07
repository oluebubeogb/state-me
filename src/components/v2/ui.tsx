import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, BookOpen, Clock, MapPin } from "lucide-react";

export interface StoryCardLike { slug: string; kindLabel: string; title: string; dek: string; img: string | null; minutes: number; place: string; lifecycle?: string }

export type Tone = "brand" | "accent" | "green" | "amber" | "red" | "sky" | "violet" | "slate";

export function IconChip({ icon: I, tone = "brand", size = 40 }: { icon: LucideIcon; tone?: Tone; size?: number }) {
  return <span className={`ic tone-${tone}`} style={{ width: size, height: size, borderRadius: size * 0.34 }}><I size={size * 0.48} strokeWidth={1.9} /></span>;
}

/** KPI card: icon in a soft tint, label, value, one plain-language sentence. The whole card opens the breakdown. */
export function StatCard({ icon, tone = "brand", label, value, caption, href, meter }: { icon: LucideIcon; tone?: Tone; label: string; value: string; caption: string; href: string; meter?: { pct: number; color: string } }) {
  return (
    <Link href={href} className="panel panel-lift group block p-5 md:p-6" title="Open the breakdown">
      <div className="flex items-center justify-between">
        <IconChip icon={icon} tone={tone} />
        <ArrowUpRight size={18} className="text-[var(--ink-3)] opacity-0 transition group-hover:opacity-100" />
      </div>
      <div className="mt-4 text-[13px] font-medium muted2">{label}</div>
      <div className="serif mt-0.5 text-[30px] font-semibold leading-tight md:text-[34px]">{value}</div>
      {meter && <div className="bar-track mt-3"><div className="bar-fill" style={{ width: `${Math.min(100, meter.pct)}%`, background: meter.color }} /></div>}
      <p className="mt-3 text-[14px] leading-snug ink2">{caption}</p>
    </Link>
  );
}

export function SectionHead({ icon, tone = "brand", eyebrow, title, action }: { icon?: LucideIcon; tone?: Tone; eyebrow?: string; title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4 md:mb-7">
      <div className="flex items-center gap-3">
        {icon && <IconChip icon={icon} tone={tone} size={36} />}
        <div>
          {eyebrow && <div className="eyebrow">{eyebrow}</div>}
          <h2 className="serif text-[24px] font-semibold leading-tight md:text-[30px]">{title}</h2>
        </div>
      </div>
      {action}
    </div>
  );
}

export function StoryCard({ st, big = false, href }: { st: StoryCardLike; big?: boolean; href: string }) {
  return (
    <Link href={href} className={`panel panel-lift group block overflow-hidden ${big ? "md:row-span-2" : ""}`}>
      <div className={`relative overflow-hidden ${big ? "aspect-[4/3] md:aspect-auto md:h-[360px]" : "aspect-[16/10]"}`}>
        {st.img ? <img src={st.img} alt="" className="img-cover transition duration-500 group-hover:scale-[1.03]" /> : <div className="flex h-full min-h-[180px] w-full items-center justify-center bg-[var(--brand-mist)]"><IconChip icon={BookOpen} tone="amber" size={56} /></div>}
        <span className="chip2 glass absolute left-3 top-3 text-[var(--ink)]">{st.kindLabel}</span>
        {st.lifecycle && st.lifecycle !== "published" && <span className="chip2 tone-amber absolute right-3 top-3">{st.lifecycle.replace("_", " ")}</span>}
      </div>
      <div className="p-5">
        <h3 className={`serif font-semibold leading-snug ${big ? "text-[24px] md:text-[28px]" : "text-[19px]"}`}>{st.title}</h3>
        <p className="mt-2 line-clamp-2 text-[14.5px] ink2">{st.dek}</p>
        <div className="mt-3 flex items-center gap-4 text-[12.5px] muted2">{st.place && <span className="flex items-center gap-1"><MapPin size={13} />{st.place}</span>}<span className="flex items-center gap-1"><Clock size={13} />{st.minutes} min read</span></div>
      </div>
    </Link>
  );
}

export function PreviewBanner({ label }: { label: string }) {
  return (
    <div className="bg-[var(--ink)] px-4 py-1.5 text-center text-[12px] text-white/80">
      Design preview · {label} · demo data and generated illustrations · <Link href="/design-preview" className="underline underline-offset-2">all previews</Link>
    </div>
  );
}
