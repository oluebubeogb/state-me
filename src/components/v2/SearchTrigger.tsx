"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Search } from "lucide-react";
import SearchPalette, { type SearchData } from "./SearchPalette";

/**
 * Prominent search bar (desktop) / icon (mobile) that opens the command palette; Cmd/Ctrl-K anywhere.
 * Live results come from /api/search (role- and visibility-aware). `data` pre-fills results (previews, tests).
 */
export default function SearchTrigger({ variant = "bar", defaultOpen = false, data, scope: mode = "public", initialQuery = "", compactUntil }: { variant?: "bar" | "hero"; defaultOpen?: boolean; data?: SearchData; scope?: "public" | "internal"; initialQuery?: string; compactUntil?: "2xl" }) {
  // compactUntil="2xl": the long search bar only shows from 1536px; below that it is a round search icon.
  const barVis = compactUntil === "2xl" ? "2xl:flex" : "md:flex";
  const iconVis = compactUntil === "2xl" ? "2xl:hidden" : "md:hidden";
  const [open, setOpen] = useState(defaultOpen);
  const [q, setQ] = useState(data?.query ?? initialQuery);
  const [type, setType] = useState("all");
  const [res, setRes] = useState<SearchData | undefined>(data);
  const [loading, setLoading] = useState(false);
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const seq = useRef(0);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); } if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => {
    if (!open || (data && q === data.query && type === "all")) return;
    const query = q.trim();
    if (query.length < 2) return;
    const n = ++seq.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(query)}&type=${type}&mode=${mode}&answer=1`);
        if (r.ok && n === seq.current) setRes((await r.json()) as SearchData);
      } finally { if (n === seq.current) setLoading(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [q, type, open, data]);
  return (
    <>
      {variant === "hero" ? (
        <button onClick={() => setOpen(true)} className="flex min-h-[58px] w-full max-w-[620px] items-center gap-3 rounded-full bg-white px-5 text-left text-[16px] text-[var(--ink-3)] shadow-[0_20px_50px_-20px_rgba(0,0,0,.5)]">
          <Search size={20} className="text-[var(--brand)]" /><span className="flex-1 truncate">Ask a question or search a project, place or budget…</span><span className="kbd hidden sm:inline-flex">⌘ K</span>
        </button>
      ) : (
        <>
          <button onClick={() => setOpen(true)} className={"hidden h-11 w-[340px] max-w-full items-center gap-2.5 rounded-full bg-[#f1f0ec] px-4 text-left text-[14px] text-[var(--ink-3)] hover:bg-[#ebe9e3] " + barVis}>
            <Search size={17} /><span className="flex-1 truncate">Search or ask a question</span><span className="kbd">⌘ K</span>
          </button>
          <button onClick={() => setOpen(true)} className={"ic tone-slate h-11 w-11 " + iconVis} aria-label="Search"><Search size={19} /></button>
        </>
      )}
      {open && mounted && createPortal(<div onClickCapture={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}><SearchPalette data={q.trim().length >= 2 ? res : undefined} query={q} onQuery={setQ} loading={loading} scope={type} onScope={setType} mode={mode} onClose={() => setOpen(false)} /></div>, document.body)}
    </>
  );
}
