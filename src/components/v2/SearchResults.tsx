/** Full search results page body (public /search and staff /find). Same permission-aware engine as the palette. */
import Link from "next/link";
import { ArrowRight, BookOpen, Building2, ChartColumn, FileText, Images, Landmark, MapPin, MessageSquareText, Route, Search, ShieldCheck, Sparkles, Target, Wallet } from "lucide-react";
import { runSearch } from "@/lib/search/service";
import type { Actor } from "@/lib/rbac";
import { IconChip, type Tone } from "./ui";

const ICON: Record<string, [typeof Route, Tone]> = { project: [Route, "brand"], budget: [Wallet, "accent"], mda: [Building2, "sky"], place: [MapPin, "green"], indicator: [Target, "violet"], evaluation: [ChartColumn, "slate"], story: [BookOpen, "amber"], news: [Landmark, "slate"], report: [MessageSquareText, "red"], document: [FileText, "sky"], photo: [Images, "green"] };
const SCOPES = [["all", "All"], ["project", "Projects"], ["story", "Stories"], ["budget", "Budget"], ["place", "Places"], ["indicator", "Results"], ["me_report", "M&E reports"], ["report", "Citizen reports"], ["document", "Documents"], ["photo", "Photos"]] as const;

export default async function SearchResults({ q, type, mode, actor, action }: { q: string; type: string; mode: "public" | "internal"; actor: Actor | null; action: string }) {
  const r = q.trim().length >= 2 ? await runSearch({ q, mode, actor, group: type, answer: true, perGroup: type === "all" ? 6 : 50 }) : null;
  const total = r?.groups.reduce((a, g) => a + g.total, 0) ?? 0;
  const link = (t: string) => `${action}?q=${encodeURIComponent(q)}&type=${t}`;
  return (
    <div>
      <form action={action} className="flex items-center gap-2 rounded-full bg-white p-1.5 pl-5 shadow-[var(--shadow)]">
        <Search size={19} className="text-[var(--brand)]" />
        <input name="q" defaultValue={q} placeholder="Search projects, places, budgets, stories… or ask a question" className="min-h-[46px] flex-1 bg-transparent text-[16px] outline-none" autoFocus />
        <input type="hidden" name="type" value={type} />
        <button className="btn2 btn2-primary">Search</button>
      </form>
      <div className="snap mt-4 pb-1 md:flex-wrap" style={{ gap: 8 }}>{SCOPES.map(([k, l]) => <Link key={k} href={link(k)} className={`chip2 min-h-[38px] px-3.5 no-underline ${k === type ? "bg-[var(--ink)] text-white" : "tone-slate"}`}>{l}</Link>)}</div>
      {!r && <p className="mt-8 muted2">Type at least two letters. Try a place name, a project, a ministry, or a question such as “How much has been spent on health this year?”</p>}
      {r?.answer && (
        <section className="mt-6 rounded-[24px] bg-[var(--brand-mist)] p-5 md:p-7">
          <div className="flex flex-wrap items-center gap-2"><IconChip icon={Sparkles} tone="violet" size={30} /><span className="text-[13px] font-semibold">Answer</span><span className="chip2 tone-green ml-auto text-[12px]"><ShieldCheck size={12} />Figures come straight from the database</span></div>
          <p className="serif mt-3 text-[17px] leading-relaxed md:text-[18px]">{r.answer.parts.map((p, i) => typeof p === "string" ? <span key={i}>{p}</span> : <Link key={i} href={p.href} className="fig">{p.text}</Link>)}</p>
          {r.answer.drills.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{r.answer.drills.map((d) => <Link key={d.href} href={d.href} className="btn2 btn2-soft min-h-[40px] text-[13.5px] no-underline">{d.label}<ArrowRight size={15} /></Link>)}</div>}
          {r.answer.sources.length > 0 && <><div className="eyebrow mt-5">Sources</div><ol className="mt-2 grid gap-2 sm:grid-cols-3">{r.answer.sources.map((s, i) => { const [I, t] = ICON[s.kind] ?? ICON.document; return <li key={s.href}><Link href={s.href} className="flex items-center gap-2 rounded-xl bg-white p-2 text-[13px] no-underline shadow-[var(--shadow-sm)]"><span className="num muted2">{i + 1}</span><IconChip icon={I} tone={t} size={26} /><span className="truncate">{s.label}</span></Link></li>; })}</ol></>}
          <p className="mt-3 text-[12px] muted2">{r.answer.by === "ai" ? "Wording by AI; every number is a live database figure." : "Automatic answer from the live figures."}</p>
        </section>
      )}
      {r && (
        <div className="mt-6 space-y-8">
          <p className="text-[14px] muted2">{total} result{total === 1 ? "" : "s"} for “{q}”{mode === "public" ? " in published data" : " you have access to"}.</p>
          {r.photos.length > 0 && (type === "all" || type === "photo") && (
            <section><div className="mb-3 flex items-center gap-2"><IconChip icon={Images} tone="green" size={30} /><h2 className="text-[16px] font-semibold">Photos</h2></div>
              <div className="snap-all" style={{ gap: 10 }}>{r.photos.map((p) => <Link key={p.src} href={p.href} className="relative block h-36 w-52 overflow-hidden rounded-2xl"><img src={p.src} alt={p.caption} className="img-cover" /><div className="shade absolute inset-0" /><span className="absolute inset-x-2 bottom-2 line-clamp-2 text-[12px] text-white">{p.caption}</span></Link>)}</div></section>
          )}
          {r.groups.map((g) => { const [I, t] = ICON[g.key] ?? ICON.document; return (
            <section key={g.key}>
              <div className="mb-3 flex items-center gap-2"><IconChip icon={I} tone={t} size={30} /><h2 className="text-[16px] font-semibold">{g.label}</h2><span className="text-[13px] muted2">{g.total}</span>{type === "all" && g.total > g.items.length && <Link href={link(g.key === "mda" ? "place" : g.key)} className="ml-auto text-[13px] font-medium text-[var(--brand)]">See all</Link>}</div>
              <ul className="grid gap-2 md:grid-cols-2">{g.items.map((it) => <li key={it.href + it.title}><Link href={it.href} className="panel panel-lift flex items-center gap-3 p-3 no-underline">{it.thumb ? <img src={it.thumb} alt="" className="h-14 w-14 flex-none rounded-xl object-cover" /> : <IconChip icon={I} tone={t} size={44} />}<div className="min-w-0"><div className="truncate text-[15px] font-medium text-[var(--ink)]">{it.title}</div><div className="truncate text-[13px] muted2">{it.sub}</div></div></Link></li>)}</ul>
            </section>
          ); })}
          {!total && <p className="muted2">Nothing found. Check the spelling or try a broader word.</p>}
        </div>
      )}
    </div>
  );
}
