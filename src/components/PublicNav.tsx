"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, ChartColumn, FileStack, House, Info, Map, Megaphone } from "lucide-react";

const TABS = [
  { href: "/", label: "Home", icon: House },
  { href: "/open-data/map", label: "Projects", icon: Map },
  { href: "/stories", label: "Stories", icon: BookOpen },
  { href: "/me-reports", label: "M&E reports", short: "Reports", icon: FileStack },
  { href: "/open-data", label: "Open data", short: "Data", icon: ChartColumn },
  { href: "/report", label: "Report", short: "Feedback", icon: Megaphone },
];
const ABOUT = { href: "/about", label: "About", icon: Info };
const TOP = [...TABS.slice(0, 5), ABOUT];

const under = (path: string, base: string) => path === base || path.startsWith(base + "/");

/** Which public nav item owns a path. Projects (the map and project pages) wins over Open data. */
export function publicNavActive(path: string, href: string): boolean {
  if (href === "/") return path === "/";
  if (href === "/open-data/map") return under(path, "/open-data/map") || under(path, "/open-data/projects");
  if (href === "/open-data") return under(path, "/open-data") && !under(path, "/open-data/map") && !under(path, "/open-data/projects");
  return under(path, href);
}

/** Pages that lay out their own full-width hero images. */
export const FULL_BLEED = ["/", "/about", "/stories/", "/open-data/projects/", "/open-data/places/", "/open-data/mdas/"];
export function isFullBleed(path: string) {
  return FULL_BLEED.some((f) => (f === "/" ? path === "/" : path.startsWith(f)));
}

/** Top nav (desktop). Uses usePathname so the active item follows client-side navigation. */
export function PublicTopNav() {
  const path = usePathname() ?? "/";
  return (
    <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Main">
      {TOP.map((t) => { const I = t.icon; const a = publicNavActive(path, t.href); return (
        <Link key={t.href} href={t.href} aria-current={a ? "page" : undefined} className={"inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-2 text-[14.5px] font-medium no-underline 2xl:px-3 " + (a ? "tone-brand" : "text-[var(--ink-2)] hover:bg-black/[.04]")}><I size={16} strokeWidth={a ? 2.2 : 1.9} aria-hidden className="shrink-0" />{t.label}</Link>
      ); })}
    </nav>
  );
}

/** Bottom tab bar (phones and tablets). */
export function PublicTabBar() {
  const path = usePathname() ?? "/";
  return (
    <nav className="tabbar fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 px-0.5 pt-1.5 sm:px-3 xl:hidden" aria-label="Main">
      {TABS.map((t) => { const a = publicNavActive(path, t.href); const I = t.icon; return (
        <Link key={t.href} href={t.href} aria-current={a ? "page" : undefined} className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium no-underline ${a ? "text-[var(--brand-dark)]" : "text-[var(--ink-3)]"}`}>
          <span className={`flex h-8 w-11 items-center justify-center rounded-full ${a ? "tone-brand" : ""}`}><I size={20} strokeWidth={a ? 2.2 : 1.8} /></span>{"short" in t ? t.short : t.label}
        </Link>
      ); })}
    </nav>
  );
}

/** Main wrapper: contained pages get the page container; full-bleed pages lay themselves out. */
export function PublicMain({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/";
  return <main className="w-full flex-1 pb-24 xl:pb-0">{isFullBleed(path) ? children : <div className={"page-container mx-auto max-w-[1240px] pb-8 md:pb-12 " + (path === "/stories" ? "pt-4 md:pt-6" : "pt-8 md:pt-12")}>{children}</div>}</main>;
}
