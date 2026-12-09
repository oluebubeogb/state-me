import Link from "next/link";
import { Megaphone } from "lucide-react";
import { PublicTopNav, PublicTabBar, PublicMain } from "./PublicNav";
import { getSettings } from "@/lib/settings";
import { getViewer } from "@/lib/auth";
import { appName, brandUnitLabels } from "@/lib/profile";
import SearchTrigger from "./v2/SearchTrigger";

export default async function PublicShell({ children }: { children: React.ReactNode }) {
  const s = await getSettings();
  const v = await getViewer();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="glass sticky top-0 z-30 shadow-[0_1px_0_var(--line)]">
        <div className="page-container mx-auto flex h-16 max-w-[1240px] items-center gap-4 md:h-[72px]">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 no-underline md:gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo" alt={`${s.profile.name} logo`} className="h-10 w-auto max-w-[64px] object-contain md:h-12" />
            <span className="min-w-0 leading-tight"><span className="serif block truncate text-[17px] font-semibold text-[var(--ink)]">{s.profile.name}</span><span className="block max-w-[260px] truncate text-[12px] muted2"><span className="sm:hidden xl:inline 2xl:hidden">{brandUnitLabels(s.profile).compact}</span><span className="hidden sm:inline xl:hidden 2xl:inline">{brandUnitLabels(s.profile).short}</span></span></span>
          </Link>
          <PublicTopNav />
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <SearchTrigger variant="bar" scope="public" barClass="w-[300px] xl:w-[240px]" kbdClass="hidden" />
            <Link href="/report" aria-label="Report an issue" title="Report an issue" className="btn2 btn2-primary hidden shrink-0 whitespace-nowrap no-underline md:inline-flex md:h-11 md:w-11 md:px-0 lg:w-auto lg:px-5 xl:h-11 xl:w-11 xl:px-0"><Megaphone size={17} /><span className="hidden lg:inline xl:hidden">Report an issue</span></Link>
          </div>
        </div>
      </header>
      <PublicMain>{children}</PublicMain>
      <footer className="bg-white text-[13px]">
        <div className="page-container mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 py-8 pb-28 muted2 xl:pb-8">
          <span>{appName(s.profile)} · {s.profile.meUnitName}{s.profile.contactEmail ? ` · ${s.profile.contactEmail}` : ""}</span>
          <span className="flex flex-wrap gap-4"><Link href="/me-reports" className="no-underline">M&amp;E reports</Link><Link href="/about" className="no-underline">About the office</Link><Link href="/track" className="no-underline">Track a report</Link><Link href="/open-data/downloads" className="no-underline">Downloads</Link><Link href={v ? "/dashboard" : "/login"} className="no-underline">{v ? "Dashboard" : "Staff sign in"}</Link><span>Published data only · Map © OpenStreetMap</span></span>
        </div>
      </footer>
      <PublicTabBar />
    </div>
  );
}
