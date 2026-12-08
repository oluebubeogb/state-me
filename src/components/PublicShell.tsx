import Link from "next/link";
import { headers } from "next/headers";
import { BookOpen, ChartColumn, FileStack, House, Info, Map, Megaphone, Search } from "lucide-react";
import { getSettings } from "@/lib/settings";
import { getViewer } from "@/lib/auth";
import { appName } from "@/lib/profile";
import SearchTrigger from "./v2/SearchTrigger";

const TABS = [
  { href: "/", label: "Home", icon: House },
  { href: "/open-data/map", label: "Projects", icon: Map },
  { href: "/stories", label: "Stories", icon: BookOpen },
  { href: "/me-reports", label: "M&E reports", short: "Reports", icon: FileStack },
  { href: "/open-data", label: "Open data", short: "Data", icon: ChartColumn },
  { href: "/report", label: "Report", short: "Feedback", icon: Megaphone },
];

const ABOUT = { href: "/about", label: "About", icon: Info };

/** Pages that lay out their own full-width hero images. */
const FULL_BLEED = ["/", "/about", "/stories/", "/open-data/projects/", "/open-data/places/", "/open-data/mdas/"];

export default async function PublicShell({ children }: { children: React.ReactNode }) {
  const s = await getSettings();
  const v = await getViewer();
  const path = (await headers()).get("x-sme-path") ?? "/";
  const on = (h: string) => (h === "/" ? path === "/" : path === h || path.startsWith(h + "/")) && !(h === "/open-data" && path.startsWith("/open-data/map"));
  return (
    <div className="flex min-h-screen flex-col">
      <header className="glass sticky top-0 z-30 shadow-[0_1px_0_var(--line)]">
        <div className="page-container mx-auto flex h-16 max-w-[1240px] items-center gap-6 md:h-[72px]">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 no-underline md:gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo" alt={`${s.profile.name} logo`} className="h-10 w-auto max-w-[64px] object-contain md:h-12" />
            <span className="min-w-0 leading-tight"><span className="serif block truncate text-[17px] font-semibold text-[var(--ink)]">{s.profile.name}</span><span className="hidden max-w-[260px] truncate text-[12px] muted2 2xl:block">{s.profile.meUnitName}</span></span>
          </Link>
          <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Main">
            {[...TABS.slice(0, 5), ABOUT].map((t) => { const I = t.icon; const a = on(t.href); return (
              <Link key={t.href} href={t.href} aria-current={a ? "page" : undefined} className={"inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-2 text-[14.5px] font-medium no-underline 2xl:px-3 " + (a ? "tone-brand" : "text-[var(--ink-2)] hover:bg-black/[.04]")}><I size={16} strokeWidth={a ? 2.2 : 1.9} aria-hidden className="shrink-0" />{t.label}</Link>
            ); })}
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <SearchTrigger variant="bar" scope="public" compactUntil="2xl" />
            <Link href="/report" className="btn2 btn2-primary hidden whitespace-nowrap no-underline md:inline-flex"><Megaphone size={17} />Report an issue</Link>
          </div>
        </div>
      </header>
      <main className="w-full flex-1 pb-24 xl:pb-0">{FULL_BLEED.some((f) => (f === "/" ? path === "/" : path.startsWith(f))) ? children : <div className="page-container mx-auto max-w-[1240px] py-8 md:py-12">{children}</div>}</main>
      <footer className="bg-white text-[13px]">
        <div className="page-container mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 py-8 pb-28 muted2 xl:pb-8">
          <span>{appName(s.profile)} · {s.profile.meUnitName}{s.profile.contactEmail ? ` · ${s.profile.contactEmail}` : ""}</span>
          <span className="flex flex-wrap gap-4"><Link href="/me-reports" className="no-underline">M&amp;E reports</Link><Link href="/about" className="no-underline">About the office</Link><Link href="/track" className="no-underline">Track a report</Link><Link href="/open-data/downloads" className="no-underline">Downloads</Link><Link href={v ? "/dashboard" : "/login"} className="no-underline">{v ? "Dashboard" : "Staff sign in"}</Link><span>Published data only · Map © OpenStreetMap</span></span>
        </div>
      </footer>
      <nav className="tabbar fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 px-0.5 pt-1.5 sm:px-3 xl:hidden" aria-label="Main">
        {TABS.map((t) => { const a = on(t.href); const I = t.icon; return (
          <Link key={t.href} href={t.href} className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium no-underline ${a ? "text-[var(--brand-dark)]" : "text-[var(--ink-3)]"}`}>
            <span className={`flex h-8 w-11 items-center justify-center rounded-full ${a ? "tone-brand" : ""}`}><I size={20} strokeWidth={a ? 2.2 : 1.8} /></span>{"short" in t ? t.short : t.label}
          </Link>
        ); })}
      </nav>
    </div>
  );
}
void Search;
