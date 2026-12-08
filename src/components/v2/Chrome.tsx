import Link from "next/link";
import { BookOpen, ChartColumn, House, LayoutGrid, Megaphone, Search, Route, Target, MessageSquareText, Wallet, Bell, Images } from "lucide-react";
import SearchTrigger from "./SearchTrigger";
import type { SearchData } from "./SearchPalette";

type Tab = { href: string; label: string; icon: typeof House; key: string };
const PUB: Tab[] = [
  { key: "home", href: "/design-preview/home", label: "Home", icon: House },
  { key: "projects", href: "/design-preview/project", label: "Projects", icon: Route },
  { key: "stories", href: "/design-preview/story", label: "Stories", icon: BookOpen },
  { key: "data", href: "/open-data", label: "Open data", icon: ChartColumn },
  { key: "report", href: "/report", label: "Report", icon: Megaphone },
];
const STAFF: Tab[] = [
  { key: "overview", href: "/design-preview/dashboard", label: "Overview", icon: LayoutGrid },
  { key: "budget", href: "/budget", label: "Budget", icon: Wallet },
  { key: "projects", href: "/design-preview/project", label: "Projects", icon: Route },
  { key: "results", href: "/results", label: "Results", icon: Target },
  { key: "feedback", href: "/feedback", label: "Citizens", icon: MessageSquareText },
];

function BottomTabs({ tabs, active }: { tabs: Tab[]; active: string }) {
  return (
    <nav className="tabbar fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 px-1 pt-1.5 md:hidden" aria-label="Main">
      {tabs.map((t) => { const on = t.key === active; const I = t.icon; return (
        <Link key={t.key} href={t.href} className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium ${on ? "text-[var(--brand-dark)]" : "text-[var(--ink-3)]"}`}>
          <span className={`flex h-8 w-12 items-center justify-center rounded-full ${on ? "tone-brand" : ""}`}><I size={20} strokeWidth={on ? 2.2 : 1.8} /></span>{t.label}
        </Link>
      ); })}
    </nav>
  );
}

export function PublicChrome({ name, unit, active, children, searchOpen = false, searchData }: { name: string; unit: string; active: string; children: React.ReactNode; searchOpen?: boolean; searchData?: SearchData }) {
  return (
    <>
      <header className="glass sticky top-0 z-30 shadow-[0_1px_0_var(--line)]">
        <div className="page-container mx-auto flex h-16 max-w-[1240px] items-center gap-6 md:h-[72px]">
          <Link href="/design-preview/home" className="flex min-w-0 items-center gap-3">
            <img src="/brand/logo" alt="" className="h-10 w-auto max-w-[60px] shrink-0 object-contain md:h-12" />
            <div className="min-w-0 leading-tight"><div className="serif truncate text-[17px] font-semibold">{name}</div><div className="hidden truncate text-[12px] muted2 sm:block">{unit}</div></div>
          </Link>
          <nav className="hidden items-center gap-1 lg:flex">
            {PUB.slice(0, 4).map((t) => <Link key={t.key} href={t.href} className={`whitespace-nowrap rounded-full px-3.5 py-2 text-[14.5px] font-medium ${t.key === active ? "tone-brand" : "ink2 hover:bg-black/[.04]"}`}>{t.label}</Link>)}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <SearchTrigger variant="bar" defaultOpen={searchOpen} data={searchData} />
            <Link href="/report" className="btn2 btn2-primary hidden whitespace-nowrap md:inline-flex"><Megaphone size={17} />Report an issue</Link>
          </div>
        </div>
      </header>
      <main className="pb-24 md:pb-0">{children}</main>
      <BottomTabs tabs={PUB} active={active} />
    </>
  );
}

export function StaffChrome({ name, unit, user, active, children, searchOpen = false, searchData }: { name: string; unit: string; user: string; active: string; children: React.ReactNode; searchOpen?: boolean; searchData?: SearchData }) {
  const side = [...STAFF, { key: "stories", href: "/design-preview/story", label: "Stories", icon: BookOpen }, { key: "media", href: "/design-preview/project", label: "Photos", icon: Images }];
  return (
    <div className="md:flex">
      <aside className="sticky top-0 hidden h-screen w-[248px] flex-none flex-col bg-white px-4 py-6 shadow-[1px_0_0_var(--line)] md:flex">
        <div className="flex items-center gap-3 px-2"><img src="/brand/logo" alt="" className="h-10 w-auto max-w-[56px] shrink-0 object-contain" /><div className="min-w-0 leading-tight"><div className="serif truncate text-[16px] font-semibold">{name}</div><div className="truncate text-[11.5px] muted2">{unit}</div></div></div>
        <nav className="mt-8 space-y-1">
          {side.map((t) => { const I = t.icon, on = t.key === active; return <Link key={t.key} href={t.href} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14.5px] font-medium ${on ? "tone-brand" : "ink2 hover:bg-black/[.04]"}`}><I size={18} strokeWidth={1.9} />{t.label}</Link>; })}
        </nav>
        <div className="mt-auto rounded-2xl tone-slate p-3 text-[12.5px]"><div className="font-semibold text-[var(--ink)]">{user}</div>Signed in · statewide view</div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="glass sticky top-0 z-30 shadow-[0_1px_0_var(--line)]">
          <div className="flex h-16 items-center gap-3 px-4 md:h-[72px] md:px-10">
            <img src="/brand/logo" alt="" className="h-9 w-auto max-w-[52px] shrink-0 object-contain md:hidden" />
            <div className="serif text-[17px] font-semibold md:hidden">{name}</div>
            <div className="ml-auto flex flex-1 items-center justify-end gap-2 md:justify-start"><SearchTrigger variant="bar" defaultOpen={searchOpen} data={searchData} /></div>
            <button className="ic tone-slate h-10 w-10" aria-label="Notifications"><Bell size={18} /></button>
          </div>
        </header>
        <main className="pb-24 md:pb-10">{children}</main>
      </div>
      <BottomTabs tabs={STAFF} active={active} />
    </div>
  );
}

export { Search };
