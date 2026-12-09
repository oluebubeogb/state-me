import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { fmtDate } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import { Database, Eye, FileText } from "lucide-react";

/** Public source documents only. Private files return 404 here even for signed-in staff (they use /sources/:id). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, lk } = await pageCtx();
  const [f] = await db.select().from(schema.sourceFiles).where(and(eq(schema.sourceFiles.id, id), eq(schema.sourceFiles.visibility, "public")));
  if (!f) notFound();
  const ex = f.extracted as { kind: "table"; sheets: { name: string; headers: string[]; rows: string[][] }[] } | { kind: "text"; pages: string[] } | null;
  const [derivedLines, derivedProjects, derivedContent] = await Promise.all([
    db.select({ id: schema.budgetLines.id, code: schema.budgetLines.code, d: schema.budgetLines.description }).from(schema.budgetLines).where(and(eq(schema.budgetLines.sourceFileId, id), eq(schema.budgetLines.lifecycle, "published"))),
    db.select({ id: schema.projects.id, code: schema.projects.code, t: schema.projects.title }).from(schema.projects).where(and(eq(schema.projects.sourceFileId, id), eq(schema.projects.lifecycle, "published"))),
    db.select({ id: schema.contentItems.id, t: schema.contentItems.title }).from(schema.contentItems).where(and(eq(schema.contentItems.sourceFileId, id), eq(schema.contentItems.lifecycle, "published"))),
  ]);
  return (
    <div>
      <PageHeader icon={FileText} tone="slate" crumbs={<nav className="mb-2 text-sm"><Link href="/open-data">Open data</Link> › Documents</nav>} title={f.filename} subtitle={<>{f.fileType.toUpperCase()} · {(f.size / 1024).toFixed(0)} KB · {f.mdaId ? lk.byId.get(f.mdaId)?.name : ""} · uploaded {fmtDate(f.createdAt, s.profile.timezone)}</>} actions={<a href={`/open-data/sources/${f.id}/file`} className="btn-primary btn-sm">Download</a>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card icon={Eye} tone="sky" className="lg:col-span-2 overflow-x-auto" title="Preview">
          {!ex ? <p className="text-sm muted">No preview.</p> : ex.kind === "table" ? ex.sheets.slice(0, 2).map((sh) => <div key={sh.name} className="mb-3"><div className="text-xs muted">{sh.name}</div><table className="tbl text-xs"><thead><tr>{sh.headers.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{sh.rows.slice(0, 50).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>)
            : ex.pages.slice(0, 5).map((p, i) => <div key={i} className="mb-3"><div className="text-xs muted">Page {i + 1}</div><pre className="whitespace-pre-wrap text-xs">{p.slice(0, 4000)}</pre></div>)}
        </Card>
        <Card icon={Database} title="Published records from this document">
          <ul className="space-y-1 text-sm">
            {derivedLines.map((x) => <li key={x.id}><Link href={`/open-data/budget-lines/${x.id}`}>{x.code} · {x.d}</Link></li>)}
            {derivedProjects.map((x) => <li key={x.id}><Link href={`/open-data/projects/${x.id}`}>{x.code} · {x.t}</Link></li>)}
            {derivedContent.map((x) => <li key={x.id}><Link href={`/open-data/news/${x.id}`}>{x.t}</Link></li>)}
          </ul>
          {!derivedLines.length && !derivedProjects.length && !derivedContent.length && <p className="text-sm muted">None yet.</p>}
        </Card>
      </div>
    </div>
  );
}
