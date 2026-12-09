"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity } from "lucide-react";

import { STAFF_NAV, STAFF_TABS } from "./staff-nav-data";

/** Active when the path is the item or below it, unless a more specific nav item also matches. */
export function staffNavActive(path: string, href: string, items: { href: string }[]): boolean {
  const under = (b: string) => path === b || path.startsWith(b + "/");
  return path === href || (href !== "/dashboard" && under(href) && !items.some((i) => i.href !== href && i.href.startsWith(href) && under(i.href)));
}

export function StaffNavList({ allowed }: { allowed: string[] }) {
  const path = usePathname() ?? "";
  const items = STAFF_NAV.filter((n) => allowed.includes(n.href));
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <nav className="space-y-5">
      {groups.map((g) => (
        <div key={g}>
          <div className="eyebrow px-3 pb-1.5 !text-[10.5px]">{g}</div>
          {items.filter((i) => i.group === g).map((i) => { const I = i.icon, on = staffNavActive(path, i.href, items); return (
            <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] font-medium no-underline ${on ? "tone-brand" : "text-[var(--ink-2)] hover:bg-black/[.04]"}`}><I size={17} strokeWidth={1.9} />{i.label}</Link>
          ); })}
        </div>
      ))}
      <Link href="/" className="flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] font-medium text-[var(--ink-2)] no-underline hover:bg-black/[.04]"><Activity size={17} />Public portal</Link>
    </nav>
  );
}

export function StaffTabBar() {
  const path = usePathname() ?? "";
  return (
    <nav className="tabbar fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 px-1 pt-1.5 lg:hidden" aria-label="Main">
      {STAFF_TABS.map((t) => { const on = staffNavActive(path, t.href, STAFF_TABS); const I = t.icon; return (
        <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium no-underline ${on ? "text-[var(--brand-dark)]" : "text-[var(--ink-3)]"}`}>
          <span className={`flex h-8 w-12 items-center justify-center rounded-full ${on ? "tone-brand" : ""}`}><I size={20} strokeWidth={on ? 2.2 : 1.8} /></span>{t.label}
        </Link>
      ); })}
    </nav>
  );
}
