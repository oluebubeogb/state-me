import Link from "next/link";
import type { Crumb } from "@/lib/drill";
import { toQuery } from "@/lib/drill";

export default function Breadcrumbs({ crumbs, base, by }: { crumbs: Crumb[]; base: string; by?: string }) {
  return (
    <nav aria-label="Drill-down path" className="mb-2 flex flex-wrap items-center gap-1 text-sm">
      {crumbs.map((c, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          {i > 0 && <span className="text-slate-400">›</span>}
          {i === crumbs.length - 1 ? <span className="font-semibold text-slate-800">{c.label}</span> : <Link href={`${base}${toQuery(c.filters, { by: undefined })}`} className="text-brand">{c.label}</Link>}
        </span>
      ))}
      {by && <span className="ml-1 muted">· by {by}</span>}
    </nav>
  );
}
