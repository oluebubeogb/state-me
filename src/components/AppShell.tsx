import Link from "next/link";
import { Menu } from "lucide-react";
import { getSettings } from "@/lib/settings";
import { getViewer } from "@/lib/auth";
import { can, roleLabel, type Permission } from "@/lib/rbac";
import { appName, brandUnitLabels } from "@/lib/profile";
import { logout } from "@/app/actions/auth";
import SearchTrigger from "./v2/SearchTrigger";
import { StaffNavList, StaffTabBar } from "./StaffNav";
import { STAFF_NAV } from "./staff-nav-data";

export default async function AppShell({ children }: { children: React.ReactNode }) {
  const s = await getSettings();
  const v = await getViewer();
  const items = STAFF_NAV.filter((n) => !n.perm || can(v?.actor, n.perm));
  const navList = <StaffNavList allowed={items.map((i) => i.href)} />;
  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden bg-white shadow-[1px_0_0_var(--line)] lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[256px] lg:shrink-0 lg:flex-col lg:overflow-y-auto">
        <Link href="/dashboard" className="flex items-center gap-3 px-5 pb-6 pt-6 no-underline">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo" alt="" className="h-11 w-auto max-w-[60px] shrink-0 object-contain" />
          <span className="min-w-0 leading-tight"><span className="serif block truncate text-[16px] font-semibold text-[var(--ink)]">{appName(s.profile)}</span><span className="block truncate text-[11.5px] muted2">{brandUnitLabels(s.profile).short}</span></span>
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
      <StaffTabBar />
    </div>
  );
}
