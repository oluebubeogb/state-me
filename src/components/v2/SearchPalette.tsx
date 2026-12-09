"use client";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, Building2, ChartColumn, CornerDownLeft, FileText, Images, Landmark, MapPin, MessageSquareText, Route, Search, Sparkles, Target, Wallet, X, ShieldCheck, TrendingUp, FileStack } from "lucide-react";

const ICONS = { project: Route, budget: Wallet, mda: Building2, place: MapPin, indicator: Target, evaluation: ChartColumn, story: BookOpen, news: Landmark, report: MessageSquareText, document: FileText, photo: Images, trend: TrendingUp, me_report: FileStack };
export type IconKey = keyof typeof ICONS;
const TONE: Record<IconKey, string> = { project: "tone-brand", budget: "tone-accent", mda: "tone-sky", place: "tone-green", indicator: "tone-violet", evaluation: "tone-slate", story: "tone-amber", news: "tone-slate", report: "tone-red", document: "tone-sky", photo: "tone-green", trend: "tone-brand", me_report: "tone-brand" };

export interface SearchItem { title: string; sub: string; href: string; thumb?: string; tag?: string }
export interface SearchGroup { key: IconKey; label: string; items: SearchItem[]; total: number }
export interface SearchAnswer { question: string; parts: (string | { text: string; href: string })[]; sources: { label: string; href: string; kind: IconKey }[]; drills: { label: string; href: string }[] }
export interface SearchData { query: string; answer?: SearchAnswer; groups: SearchGroup[]; photos?: { src: string; caption: string; href: string }[] }

export const SUGGESTIONS = ["Which projects are behind schedule?", "How much has been released this quarter?", "Boreholes completed this year", "Schools with new classrooms", "Reports about flooding"];
const SCOPES: { key: string; label: string }[] = [{ key: "all", label: "All" }, { key: "project", label: "Projects" }, { key: "budget", label: "Budget" }, { key: "place", label: "Places" }, { key: "story", label: "Stories" }, { key: "me_report", label: "M&E reports" }, { key: "document", label: "Documents" }, { key: "photo", label: "Photos" }, { key: "report", label: "Citizen reports" }];

function Ic({ k, size = 40 }: { k: string; size?: number }) { const I = ICONS[k as IconKey] ?? FileText; return <span className={`ic ${TONE[k as IconKey] ?? "tone-slate"}`} style={{ width: size, height: size, borderRadius: size * 0.32 }}><I size={size * 0.46} strokeWidth={1.9} /></span>; }

export default function SearchPalette({ data, onClose, query, onQuery, loading = false, error = null, scope = "all", onScope, suggestions = SUGGESTIONS, mode }: { data?: SearchData; onClose: () => void; query?: string; onQuery?: (q: string) => void; loading?: boolean; error?: string | null; scope?: string; onScope?: (s: string) => void; suggestions?: string[]; mode?: "public" | "internal" }) {
  const q = query ?? data?.query ?? "";
  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center md:items-start md:bg-[rgba(10,20,16,.42)] md:px-6 md:pt-[8vh] md:backdrop-blur-[3px]" role="dialog" aria-modal="true" aria-label="Search">
      <div className="flex w-full flex-col overflow-hidden bg-white md:max-h-[84vh] md:max-w-[820px] md:rounded-[24px] md:shadow-[0_30px_80px_-20px_rgba(10,20,16,.45)]">
        <div className="flex items-center gap-3 px-4 pt-3 pb-2 md:px-6 md:pt-5">
          <button onClick={onClose} className="ic tone-slate h-11 w-11 md:hidden" aria-label="Close search"><ArrowLeft size={20} /></button>
          <Search size={22} className="hidden text-[var(--brand)] md:block" />
          <input autoFocus value={q} onChange={(e) => onQuery?.(e.target.value)} placeholder="Ask anything, or search projects, places, budgets…" aria-label="Search" className="min-w-0 flex-1 bg-transparent py-2 text-[17px] outline-none placeholder:text-[var(--ink-3)]" />
          {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--brand)] border-t-transparent" />}
          {q && <button onClick={() => onQuery?.("")} className="ic tone-slate h-8 w-8" aria-label="Clear"><X size={15} /></button>}
          <button type="button" onClick={onClose} aria-label="Close search" title="Close search (Esc)" className="kbd hidden cursor-pointer hover:bg-[#e6e4de] md:inline-flex">esc</button>
        </div>
        <div className="snap px-4 pb-3 md:px-6" style={{ gap: 8 }}>
          {SCOPES.map((s) => <button key={s.key} onClick={() => onScope?.(s.key)} className={`chip2 min-h-[36px] px-3.5 text-[13.5px] ${s.key === scope ? "bg-[var(--ink)] text-white" : "tone-slate"}`}>{s.label}</button>)}
        </div>
        <div className="flex-1 overflow-y-auto border-t border-[var(--line)] px-4 py-4 md:px-6 md:py-5">
          {q && data?.answer && (
            <section className="rounded-[20px] p-5 md:p-6" style={{ background: "linear-gradient(135deg, var(--tint) 0%, #fff 70%)", boxShadow: "inset 0 0 0 1px var(--line)" }}>
              <div className="flex items-center gap-2.5"><span className="ic tone-violet h-8 w-8"><Sparkles size={16} /></span><span className="text-[13px] font-semibold">Answer</span><span className="chip2 tone-slate ml-auto text-[11.5px]"><ShieldCheck size={12} />{mode === "public" ? "From published records" : "Only records you may see"}</span></div>
              <p className="serif mt-3 text-[17px] leading-relaxed">{(data.answer.parts ?? []).map((p, i) => typeof p === "string" ? <span key={i}>{p}</span> : <Link key={i} href={p.href} className="fig">{p.text}</Link>)}</p>
              <div className="mt-4 flex flex-wrap gap-2">{(data.answer.drills ?? []).map((d) => <Link key={d.href} href={d.href} className="btn2 btn2-soft min-h-[40px] px-4 text-[13.5px]">{d.label}<ArrowRight size={15} /></Link>)}</div>
              <div className="mt-4 text-[12px] font-semibold uppercase tracking-[.12em] muted2">Sources</div>
              <ol className="mt-2 grid gap-2 sm:grid-cols-3">{(data.answer.sources ?? []).map((s, i) => <li key={s.href}><Link href={s.href} className="flex items-center gap-2 rounded-xl bg-white p-2 text-[13px] shadow-[var(--shadow-sm)]"><span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[var(--ink)] text-[11px] font-bold text-white">{i + 1}</span><span className="line-clamp-2 leading-snug">{s.label}</span></Link></li>)}</ol>
            </section>
          )}
          {q && error && <p role="status" className="mb-4 rounded-2xl tone-amber px-4 py-3 text-[14px]">{error}</p>}
          {(!data || !q) && (
            <section>
              <div className="eyebrow mb-3">Try asking</div>
              <div className="flex flex-wrap gap-2">{suggestions.map((s) => <button key={s} onClick={() => onQuery?.(s)} className="chip2 tone-brand min-h-[40px] px-4 text-[14px]"><Sparkles size={14} />{s}</button>)}</div>
            </section>
          )}
          {q && data && (data.groups ?? []).every((g) => !g.items?.length) && !data.answer && !loading && <p className="mt-6 text-center text-[14px] muted2">Nothing found for “{q}”. Try fewer words or another spelling.</p>}
          {q && data?.groups?.map((g) => g.items?.length > 0 && (
            <section key={g.key} className="mt-6">
              <div className="mb-2 flex items-center gap-2"><Ic k={g.key} size={26} /><h3 className="text-[14px] font-semibold">{g.label}</h3><span className="text-[12.5px] muted2">{g.total}</span><Link href={`${mode === "internal" ? "/find" : "/search"}?q=${encodeURIComponent(q)}&type=${g.key}`} onClick={onClose} className="ml-auto text-[13px] font-medium text-[var(--brand)]">See all</Link></div>
              <ul className="space-y-1">{g.items.map((it) => (
                <li key={it.href + it.title}><Link href={it.href} className="group flex items-center gap-3 rounded-2xl p-2 hover:bg-black/[.035]">
                  {it.thumb ? <img src={it.thumb} alt="" className="h-12 w-16 flex-none rounded-xl object-cover" /> : <Ic k={g.key} size={48} />}
                  <div className="min-w-0 flex-1"><div className="truncate text-[15px] font-medium">{it.title}</div><div className="truncate text-[13px] muted2">{it.sub}</div></div>
                  {it.tag && <span className="chip2 tone-slate hidden text-[11.5px] sm:inline-flex">{it.tag}</span>}
                  <ArrowRight size={16} className="text-[var(--ink-3)] opacity-0 group-hover:opacity-100" />
                </Link></li>
              ))}</ul>
            </section>
          ))}
          {q && data?.photos && data.photos.length > 0 && (
            <section className="mt-6">
              <div className="mb-2 flex items-center gap-2"><Ic k="photo" size={26} /><h3 className="text-[14px] font-semibold">Photos</h3><span className="text-[12.5px] muted2">matched by AI captions</span></div>
              <div className="snap" style={{ gap: 10 }}>{data.photos.map((p) => <Link key={p.src} href={p.href} className="relative block h-28 w-40 overflow-hidden rounded-2xl"><img src={p.src} alt="" className="img-cover" /><span className="shade absolute inset-0" /><span className="absolute inset-x-2 bottom-1.5 line-clamp-1 text-[11.5px] font-medium text-white">{p.caption}</span></Link>)}</div>
            </section>
          )}
          {q && data && (
            <section className="mt-6"><div className="eyebrow mb-2">Related questions</div><div className="flex flex-wrap gap-2">{suggestions.slice(0, 3).map((s) => <button key={s} onClick={() => onQuery?.(s)} className="chip2 tone-slate min-h-[38px] px-3.5 text-[13.5px]">{s}</button>)}</div></section>
          )}
        </div>
        <div className="hidden items-center gap-4 border-t border-[var(--line)] px-6 py-3 text-[12px] muted2 md:flex">
          <span className="flex items-center gap-1.5"><span className="kbd">↑</span><span className="kbd">↓</span>navigate</span>
          <span className="flex items-center gap-1.5"><span className="kbd"><CornerDownLeft size={11} /></span>open</span>
          <span className="ml-auto">Results follow your role and only show what you may see.</span>
        </div>
      </div>
    </div>
  );
}
