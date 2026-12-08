import Link from "next/link";
import { headers } from "next/headers";
import { BookOpen, ChartColumn, FileStack, House, Map, Megaphone, Search } from "lucide-react";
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
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-6 px-4 md:h-[72px] md:px-8">
          <Link href="/" className="flex min-w-0 items-center gap-3 no-underline">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo" alt={`${s.profile.name} logo`} className="h-9 w-9 rounded-full object-contain md:h-10 md:w-10" />
            <span className="min-w-0 leading-tight"><span className="serif block truncate text-[17px] font-semibold text-[var(--ink)]">{s.profile.name}</span><span className="hidden truncate text-[12px] muted2 sm:block">{s.profile.meUnitName}</span></span>
          </Link>
          <nav className="hidden items-center gap-1 lg:flex">
            {TABS.slice(0, 5).map((t) => <Link key={t.href} href={t.href} className={`whitespace-nowrap rounded-full px-3.5 py-2 text-[14.5px] font-medium no-underline ${on(t.href) ? "tone-brand" : "text-[var(--ink-2)] hover:bg-black/[.04]"}`}>{t.label}</Link>)}
            <Link href="/about" className={`whitespace-nowrap rounded-full px-3.5 py-2 text-[14.5px] font-medium no-underline ${on("/about") ? "tone-brand" : "text-[var(--ink-2)] hover:bg-black/[.04]"}`}>About</Link>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <SearchTrigger variant="bar" scope="public" />
            <Link href="/report" className="btn2 btn2-primary hidden whitespace-nowrap no-underline md:inline-flex"><Megaphone size={17} />Report an issue</Link>
            <Link href={v ? "/dashboard" : "/login"} className="hidden whitespace-nowrap text-[13.5px] font-medium text-[var(--ink-2)] no-underline xl:inline">{v ? "Dashboard" : "Staff sign in"}</Link>
          </div>
        </div>
      </header>
      <main className="w-full flex-1 pb-24 md:pb-0">{FULL_BLEED.some((f) => (f === "/" ? path === "/" : path.startsWith(f))) ? children : <div className="mx-auto max-w-[1240px] px-4 py-8 md:px-8 md:py-12">{children}</div>}</main>
      <footer className="bg-white text-[13px]">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-5 py-8 pb-28 muted2 md:px-8 md:pb-8">
          <span>{appName(s.profile)} · {s.profile.meUnitName}{s.profile.contactEmail ? ` · ${s.profile.contactEmail}` : ""}</span>
          <span className="flex flex-wrap gap-4"><Link href="/me-reports" className="no-underline">M&amp;E reports</Link><Link href="/about" className="no-underline">About the office</Link><Link href="/track" className="no-underline">Track a report</Link><Link href="/open-data/downloads" className="no-underline">Downloads</Link><Link href={v ? "/dashboard" : "/login"} className="no-underline">{v ? "Dashboard" : "Staff sign in"}</Link><span>Published data only · Map © OpenStreetMap</span></span>
        </div>
      </footer>
      <nav className="tabbar fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 px-0.5 pt-1.5 md:hidden" aria-label="Main">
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
