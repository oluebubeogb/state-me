import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, ChartColumn, Inbox } from "lucide-react";
import { IconChip, type Tone } from "./v2/ui";
export { IconChip, type Tone };
import type { Rag } from "@/lib/budget-math";
import { LIFECYCLE_LABEL, type Lifecycle } from "@/lib/lifecycle";

export function PageHeader({ title, subtitle, actions, crumbs, icon, tone = "brand" }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; crumbs?: React.ReactNode; eyebrow?: React.ReactNode; icon: LucideIcon; tone?: Tone }) {
  return (
    <div className="mb-6 md:mb-8">
      {crumbs}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="shrink-0"><IconChip icon={icon} tone={tone} size={44} /></span>
          <div className="min-w-0">
            <h1 className="text-[var(--ink)]">{title}</h1>
            {subtitle && <div className="mt-1.5 text-[14.5px] muted2">{subtitle}</div>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

type CardBase = { children: React.ReactNode; className?: string; actions?: React.ReactNode; id?: string; tone?: Tone; sub?: React.ReactNode };
/** A card with a title must carry a tinted icon chip, so every section header looks the same. */
type CardProps = CardBase & ({ title: React.ReactNode; icon: LucideIcon } | { title?: undefined; icon?: LucideIcon });

export function Card({ title, children, className = "", actions, id, icon, tone = "brand", sub }: CardProps) {
  return (
    <section id={id} className={`card p-5 md:p-6 ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {icon && title && <IconChip icon={icon} tone={tone} size={34} />}
            <div className="min-w-0"><h2 className="text-[16px] font-semibold text-[var(--ink)]">{title}</h2>{sub && <p className="text-[13px] muted2">{sub}</p>}</div>
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** A KPI card: icon in a soft tint, label, serif value, a plain-language caption. The whole card opens the breakdown. */
export function Kpi({ label, value, sub, caption, href, tone, icon = ChartColumn, meter }: { label: string; value: React.ReactNode; sub?: React.ReactNode; caption?: React.ReactNode; href: string; tone?: "good" | "warn" | "bad" | Tone; icon?: LucideIcon; meter?: { pct: number; color?: string } }) {
  const t: Tone = tone === "good" ? "green" : tone === "warn" ? "amber" : tone === "bad" ? "red" : (tone ?? "brand");
  const meterColor = meter?.color ?? (t === "green" ? "#12a26b" : t === "amber" ? "#e39a1b" : t === "red" ? "#e0533d" : "var(--brand)");
  return (
    <Link href={href} className="panel panel-lift group block p-5 text-[var(--ink)] no-underline md:p-6" title="Open the breakdown">
      <div className="flex items-center justify-between"><IconChip icon={icon} tone={t} /><ArrowUpRight size={18} className="text-[var(--ink-3)] opacity-0 transition group-hover:opacity-100" /></div>
      <div className="mt-4 text-[13px] font-medium muted2">{label}</div>
      <div className="serif mt-0.5 text-[20px] font-semibold leading-tight num md:text-[24px]">{value}</div>
      {meter && <div className="bar-track mt-3"><div className="bar-fill" style={{ width: `${Math.max(0, Math.min(100, meter.pct))}%`, background: meterColor }} /></div>}
      {(caption ?? sub) && <p className="mt-3 text-[14px] leading-snug ink2">{caption ?? sub}</p>}
    </Link>
  );
}

const RAG_CLS: Record<Rag, string> = { green: "bg-emerald-100 text-emerald-800", amber: "bg-amber-100 text-amber-900", red: "bg-red-100 text-red-800", grey: "bg-slate-100 text-slate-600" };
export const RAG_HEX: Record<Rag, string> = { green: "#10b981", amber: "#f59e0b", red: "#ef4444", grey: "#94a3b8" };
export function RagBadge({ rag }: { rag: Rag }) {
  return <span className={`chip ${RAG_CLS[rag]}`}><span className="inline-block h-2 w-2 rounded-full" style={{ background: RAG_HEX[rag] }} />{rag === "grey" ? "Not rated" : rag[0].toUpperCase() + rag.slice(1)}</span>;
}

const LC_CLS: Record<Lifecycle, string> = { draft: "bg-slate-100 text-slate-700", in_review: "bg-amber-100 text-amber-900", published: "bg-emerald-100 text-emerald-800", archived: "bg-indigo-100 text-indigo-800", trashed: "bg-red-100 text-red-700" };
export function LifecycleBadge({ l }: { l: Lifecycle }) { return <span className={`chip ${LC_CLS[l]}`}>{LIFECYCLE_LABEL[l]}</span>; }

export function StatusChip({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "green" | "amber" | "red" | "blue" }) {
  const c = { slate: "bg-slate-100 text-slate-700", green: "bg-emerald-100 text-emerald-800", amber: "bg-amber-100 text-amber-900", red: "bg-red-100 text-red-800", blue: "bg-sky-100 text-sky-800" }[tone];
  return <span className={`chip ${c}`}>{children}</span>;
}

export function Progress({ value, color, label }: { value: number; color?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <div className="flex items-center gap-2" title={label}>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${v}%`, background: color ?? "var(--brand)" }} /></div>
      <span className="w-10 text-right text-xs num text-slate-600">{Math.round(v)}%</span>
    </div>
  );
}

export function Empty({ children, icon = Inbox }: { children: React.ReactNode; icon?: LucideIcon }) { return <div className="flex flex-col items-center gap-3 rounded-2xl bg-[#f4f3ef] px-6 py-8 text-center text-[14px] muted2"><IconChip icon={icon} tone="slate" size={44} /><div>{children}</div></div>; }

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "ok" | "error"; children: React.ReactNode }) {
  const c = { info: "border-sky-200 bg-sky-50 text-sky-900", warn: "border-amber-200 bg-amber-50 text-amber-900", ok: "border-emerald-200 bg-emerald-50 text-emerald-900", error: "border-red-200 bg-red-50 text-red-900" }[tone];
  return <div className={`rounded-2xl border px-4 py-2.5 text-sm ${c}`}>{children}</div>;
}

/** A number that opens its breakdown. */
export function DrillNum({ href, children, className = "" }: { href: string; children: React.ReactNode; className?: string }) {
  return <Link href={href} className={`drill num ${className}`} title="Open the breakdown">{children}</Link>;
}

/** Vertical timeline of updates: a small icon chip per entry (no coloured side stripes). */
export function Timeline({ items }: { items: { key: string; when: React.ReactNode; body: React.ReactNode; tone?: Tone }[] }) {
  return (
    <ol className="space-y-3">
      {items.map((u) => (
        <li key={u.key} className="flex gap-3">
          <span className={`ic tone-${u.tone ?? "brand"} mt-0.5 h-7 w-7 rounded-full`}><span className="h-2 w-2 rounded-full bg-current" /></span>
          <div className="min-w-0 text-[14px]"><div className="text-[12px] muted2">{u.when}</div><div className="ink2">{u.body}</div></div>
        </li>
      ))}
    </ol>
  );
}
