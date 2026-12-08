import Link from "next/link";
import { headers } from "next/headers";
import type { LucideIcon } from "lucide-react";
import { Activity, BookOpen, Building2, ChartColumn, ClipboardCheck, Cog, FileStack, FileText, FlaskConical, Globe, Image as ImageIcon, LayoutGrid, Map, Menu, MessageSquareText, Route, ScrollText, Sparkles, Target, TriangleAlert, Users, Wallet, Camera, Library, Landmark } from "lucide-react";
import { getSettings } from "@/lib/settings";
import { getViewer } from "@/lib/auth";
import { can, roleLabel, type Permission } from "@/lib/rbac";
import { appName } from "@/lib/profile";
import { logout } from "@/app/actions/auth";
import SearchTrigger from "./v2/SearchTrigger";

type Item = { href: string; label: string; perm?: Permission; group: string; icon: LucideIcon };
const NAV: Item[] = [
  { href: "/dashboard", label: "Executive dashboard", group: "Overview", icon: LayoutGrid },
  { href: "/ask", label: "Ask the data", group: "Overview", perm: "data.read", icon: Sparkles },
  { href: "/anomalies", label: "Anomaly flags", group: "Overview", icon: TriangleAlert },
  { href: "/budget", label: "Budget performance", group: "Budget & projects", icon: Wallet },
  { href: "/projects", label: "Project register", group: "Budget & projects", icon: Route },
  { href: "/projects/map", label: "Project map", group: "Budget & projects", icon: Map },
  { href: "/field", label: "Site visit (offline)", group: "Budget & projects", perm: "visit.create", icon: Camera },
  { href: "/results", label: "Results framework", group: "Results", icon: Target },
  { href: "/results/scorecard", label: "MDA scorecards", group: "Results", icon: Building2 },
  { href: "/results/approvals", label: "Data approvals", group: "Results", icon: ClipboardCheck },
  { href: "/evaluations", label: "Evaluations", group: "Results", icon: FlaskConical },
  { href: "/feedback", label: "Citizen feedback", group: "Citizens", icon: MessageSquareText },
  { href: "/newsroom", label: "Stories", group: "Content", icon: BookOpen },
  { href: "/ingest", label: "Documents & imports", group: "Content", perm: "ingest.upload", icon: FileStack },
  { href: "/content", label: "Content & lifecycle", group: "Content", icon: Library },
  { href: "/publications", label: "M&E reports", group: "Content", icon: FileStack },
  { href: "/reports", label: "Exports & narratives", group: "Content", icon: FileText },
  { href: "/admin/settings", label: "State settings", group: "Admin", perm: "settings.manage", icon: Cog },
  { href: "/admin/office", label: "M&E office & leadership", group: "Admin", perm: "office.manage", icon: Landmark },
  { href: "/admin/geography", label: "Geography & MDAs", group: "Admin", perm: "settings.manage", icon: Globe },
  { href: "/admin/users", label: "Users & roles", group: "Admin", perm: "users.manage", icon: Users },
  { href: "/admin/ai", label: "AI settings", group: "Admin", perm: "settings.manage", icon: Sparkles },
  { href: "/admin/audit", label: "Audit trail", group: "Admin", perm: "audit.view", icon: ScrollText },
];
const TABS: Item[] = [
  { href: "/dashboard", label: "Overview", group: "", icon: LayoutGrid },
  { href: "/budget", label: "Budget", group: "", icon: Wallet },
  { href: "/projects", label: "Projects", group: "", icon: Route },
  { href: "/results", label: "Results", group: "", icon: Target },
  { href: "/feedback", label: "Citizens", group: "", icon: MessageSquareText },
];

export default async function AppShell({ children }: { children: React.ReactNode }) {
  const s = await getSettings();
  const v = await getViewer();
  const path = (await headers()).get("x-sme-path") ?? "";
  const items = NAV.filter((n) => !n.perm || can(v?.actor, n.perm));
  const groups = [...new Set(items.map((i) => i.group))];
  const active = (href: string) => path === href || (href !== "/dashboard" && path.startsWith(href + "/") && !items.some((i) => i.href !== href && i.href.startsWith(href) && path.startsWith(i.href)));
  const navList = (
    <nav className="space-y-5">
      {groups.map((g) => (
        <div key={g}>
          <div className="eyebrow px-3 pb-1.5 !text-[10.5px]">{g}</div>
          {items.filter((i) => i.group === g).map((i) => { const I = i.icon, on = active(i.href); return (
            <Link key={i.href} href={i.href} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] font-medium no-underline ${on ? "tone-brand" : "text-[var(--ink-2)] hover:bg-black/[.04]"}`}><I size={17} strokeWidth={1.9} />{i.label}</Link>
          ); })}
        </div>
      ))}
      <Link href="/" className="flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] font-medium text-[var(--ink-2)] no-underline hover:bg-black/[.04]"><Activity size={17} />Public portal</Link>
    </nav>
  );
  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden bg-white shadow-[1px_0_0_var(--line)] lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[256px] lg:shrink-0 lg:flex-col lg:overflow-y-auto">
        <Link href="/dashboard" className="flex items-center gap-3 px-5 pb-6 pt-6 no-underline">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo" alt="" className="h-11 w-auto max-w-[60px] shrink-0 object-contain" />
          <span className="min-w-0 leading-tight"><span className="serif block truncate text-[16px] font-semibold text-[var(--ink)]">{appName(s.profile)}</span><span className="block truncate text-[11.5px] muted2">{s.profile.meUnitName}</span></span>
        </Link>
        <div className="flex-1 px-3 pb-6">{navList}</div>
        {v && <form action={logout} className="m-3 rounded-2xl tone-slate p-3 text-[12.5px]"><div className="font-semibold text-[var(--ink)]">{v.user.displayName}</div><div className="flex items-center justify-between gap-2">{roleLabel(v.user.role, s.areaLevels[0]?.label)}<button className="font-semibold text-[var(--brand)]">Sign out</button></div></form>}
      </aside>
      <div className="min-w-0 flex-1">
        <header className="glass sticky top-0 z-30 shadow-[0_1px_0_var(--line)]">
          <div className="page-container flex h-16 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo" alt="" className="h-9 w-auto max-w-[52px] shrink-0 object-contain lg:hidden" />
            <span className="serif truncate text-[16px] font-semibold lg:hidden">{s.profile.shortName || s.profile.name}</span>
            <div className="ml-auto flex items-center gap-2 lg:ml-0 lg:flex-1"><SearchTrigger variant="bar" scope="internal" /></div>
            {v ? <span className="hidden text-[13px] muted2 xl:inline">{v.user.displayName} · {roleLabel(v.user.role, s.areaLevels[0]?.label)}</span> : <Link href="/login" className="btn-soft btn-sm">Sign in</Link>}
            <details className="relative lg:hidden">
              <summary className="ic tone-slate h-11 w-11 cursor-pointer list-none" aria-label="Menu"><Menu size={19} /></summary>
              <div className="fixed inset-x-0 bottom-0 top-16 z-40 overflow-y-auto bg-white px-4 pb-28 pt-4">{navList}{v && <form action={logout} className="mt-4"><button className="btn-soft w-full">Sign out {v.user.displayName}</button></form>}</div>
            </details>
          </div>
        </header>
        <main className="page-container mx-auto max-w-[1280px] pb-28 pt-6 md:pt-8 lg:pb-12">{children}</main>
      </div>
      <nav className="tabbar fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 px-1 pt-1.5 lg:hidden" aria-label="Main">
        {TABS.map((t) => { const on = active(t.href); const I = t.icon; return (
          <Link key={t.href} href={t.href} className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium no-underline ${on ? "text-[var(--brand-dark)]" : "text-[var(--ink-3)]"}`}>
            <span className={`flex h-8 w-12 items-center justify-center rounded-full ${on ? "tone-brand" : ""}`}><I size={20} strokeWidth={on ? 2.2 : 1.8} /></span>{t.label}
          </Link>
        ); })}
      </nav>
    </div>
  );
}
void ChartColumn; void ImageIcon;
