"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Search } from "lucide-react";
import SearchPalette, { type SearchData } from "./SearchPalette";
import SearchBoundary from "./SearchBoundary";

/**
 * Prominent search bar (desktop) / icon (mobile) that opens the command palette; Cmd/Ctrl-K anywhere.
 * Live results come from /api/search (role- and visibility-aware). `data` pre-fills results (previews, tests).
 */
export default function SearchTrigger({ variant = "bar", defaultOpen = false, data, scope: mode = "public", initialQuery = "", barClass = "w-[510px]", kbdClass = "" }: { variant?: "bar" | "hero" | "icon"; defaultOpen?: boolean; data?: SearchData; scope?: "public" | "internal"; initialQuery?: string; barClass?: string; kbdClass?: string }) {
  // The bar shows from md (768px) up; below that it is a round search icon.
const [open, setOpen] = useState(defaultOpen);
  const [q, setQ] = useState(data?.query ?? initialQuery);
  const [type, setType] = useState("all");
  const [res, setRes] = useState<SearchData | undefined>(data);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const seq = useRef(0);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !e.defaultPrevented) { e.preventDefault(); setOpen(true); } if (e.key === "Escape") setOpen(false); };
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
        const j = r.ok ? ((await r.json().catch(() => null)) as SearchData | null) : null;
        if (n === seq.current) {
          if (j && Array.isArray(j.groups) && !(j as { error?: string }).error) { setRes({ ...j, photos: j.photos ?? [] }); setError(null); }
          else setError(r.status === 429 ? "Too many searches. Please wait a moment and try again." : "Search is unavailable right now. Please try again.");
        }
      } catch { if (n === seq.current) setError("Search is unavailable right now. Please try again."); }
      finally { if (n === seq.current) setLoading(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [q, type, open, data]);
  return (
    <>
      {variant === "icon" ? (
        <button onClick={() => setOpen(true)} className="ic tone-slate h-11 w-11 shrink-0" aria-label="Search" title="Search (⌘K)"><Search size={19} /></button>
      ) : variant === "hero" ? (
        <button onClick={() => setOpen(true)} className="flex min-h-[58px] w-full max-w-[620px] items-center gap-3 rounded-full bg-white px-5 text-left text-[16px] text-[var(--ink-3)] shadow-[0_20px_50px_-20px_rgba(0,0,0,.5)]">
          <Search size={20} className="text-[var(--brand)]" /><span className="flex-1 truncate">Ask a question or search a project, place or budget…</span><span className="kbd hidden sm:inline-flex">⌘ K</span>
        </button>
      ) : (
        <>
          <button onClick={() => setOpen(true)} className={"hidden h-11 max-w-full shrink-0 items-center gap-2.5 rounded-full bg-[#f1f0ec] px-4 text-left text-[14px] text-[var(--ink-3)] hover:bg-[#ebe9e3] md:flex " + barClass}>
            <Search size={17} /><span className="flex-1 truncate">Search projects, places…</span><span className={"kbd ml-auto " + kbdClass}>⌘ K</span>
          </button>
          <button onClick={() => setOpen(true)} className="ic tone-slate h-11 w-11 md:hidden" aria-label="Search"><Search size={19} /></button>
        </>
      )}
      {open && mounted && createPortal(<div onClickCapture={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}><SearchBoundary onClose={() => setOpen(false)}><SearchPalette data={q.trim().length >= 2 ? res : undefined} query={q} onQuery={setQ} loading={loading} error={error} scope={type} onScope={setType} mode={mode} onClose={() => setOpen(false)} /></SearchBoundary></div>, document.body)}
    </>
  );
}
