import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import Dashboard from "@/components/Dashboard";
import { PageSummary } from "@/components/v2/blocks";
import { Database } from "lucide-react";
import FilterBar from "@/components/FilterBar";
import Scorecard from "@/components/Scorecard";
import { Card, PageHeader } from "@/components/ui";
import { parseFilters } from "@/lib/drill";
import { pageCtx, type Sp } from "@/lib/page";
import { fmtDate } from "@/lib/format";
import { DATASETS } from "@/lib/open-data";

export const metadata = { title: "Open data" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const { s, lk } = await pageCtx();
  const f = parseFilters(sp);
  const pub = lk.fys.filter((y) => y.published);
  if (!("fy" in sp)) { const cur = pub.find((y) => y.isCurrent) ?? pub.at(-1); if (cur) f.fy = cur.id; }
  const [news, files] = await Promise.all([
    db.select().from(schema.contentItems).where(and(eq(schema.contentItems.lifecycle, "published"), eq(schema.contentItems.kind, "news"))).orderBy(desc(schema.contentItems.publishedAt)).limit(5),
    db.select().from(schema.sourceFiles).where(eq(schema.sourceFiles.visibility, "public")).orderBy(desc(schema.sourceFiles.createdAt)).limit(10),
  ]);
  return (
    <div>
      <PageHeader eyebrow="Open data" icon={Database} title="Every figure, down to the record" subtitle={<>Published figures for {s.profile.officialName || s.profile.name}. Click any number, bar or slice to see the records behind it; every breakdown adds up to its total.</>} actions={<Link href="/open-data/downloads" className="btn-soft btn-sm">Download datasets</Link>} />
      <div className="mb-6"><PageSummary page="open_data" publicOnly /></div>
      <FilterBar f={f} action="/open-data" />
      <Dashboard f={f} base="/open-data/explore" publicMode />
      <Card className="mt-4" title="MDA scorecards"><Scorecard base="/open-data/explore" publicMode fy={f.fy} mdaHref={(id) => `/open-data/mdas/${id}`} /></Card>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Datasets">
          <ul className="space-y-1 text-sm">{Object.entries(DATASETS).map(([k, d]) => <li key={k} className="flex justify-between gap-2"><span>{d.label}</span><span className="whitespace-nowrap"><a href={`/api/open-data/${k}?format=csv`}>CSV</a> · <a href={`/api/open-data/${k}?format=json`}>JSON</a> · <a href={`/api/open-data/${k}?format=xlsx`}>Excel</a></span></li>)}</ul>
        </Card>
        <Card title="Public documents">
          {files.length ? <ul className="space-y-1 text-sm">{files.map((x) => <li key={x.id}><Link href={`/open-data/sources/${x.id}`}>{x.filename}</Link> <span className="text-xs muted">{x.fileType.toUpperCase()} · {fmtDate(x.createdAt, s.profile.timezone)}</span></li>)}</ul> : <p className="text-sm muted">No public documents yet.</p>}
        </Card>
        <Card title="News">
          {news.length ? <ul className="space-y-1 text-sm">{news.map((n) => <li key={n.id}><Link href={`/open-data/news/${n.id}`}>{n.title}</Link> <span className="text-xs muted">{fmtDate(n.publishedAt, s.profile.timezone)}</span></li>)}</ul> : <p className="text-sm muted">No news yet.</p>}
        </Card>
      </div>
    </div>
  );
}
