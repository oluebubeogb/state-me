import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { requireViewer } from "@/lib/auth";
import { inScope } from "@/lib/rbac";
import { fmtDateTime } from "@/lib/format";
import { Card, PageHeader, StatusChip } from "@/components/ui";
import UploadForm from "@/components/ingest/UploadForm";
import { FileStack, Files, Upload } from "lucide-react";

export const metadata = { title: "Documents & imports" };
export default async function Page() {
  const v = await requireViewer("ingest.upload");
  const { s, lk } = await pageCtx();
  const files = (await db.select({ f: schema.sourceFiles, pending: sql<number>`(select count(*)::int from ingest_items i where i.source_file_id = ${schema.sourceFiles.id} and i.status = 'pending')`, approved: sql<number>`(select count(*)::int from ingest_items i where i.source_file_id = ${schema.sourceFiles.id} and i.status = 'approved')` }).from(schema.sourceFiles).orderBy(desc(schema.sourceFiles.createdAt)))
    .filter((x) => inScope(v.actor, { mdaId: x.f.mdaId }));
  return (
    <div>
      <PageHeader icon={FileStack} title="Documents & imports" subtitle="Upload source files. The worker extracts tables and text, proposes records, and everything waits here for a person to review." />
      <Card icon={Upload} tone="sky" title="Upload a source file" className="mb-4"><UploadForm /></Card>
      <Card icon={Files} tone="slate" title="Source files" className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>File</th><th>Type</th><th>MDA</th><th>Visibility</th><th>Status</th><th className="r">To review</th><th className="r">Approved</th><th>Uploaded</th></tr></thead>
          <tbody>{files.map(({ f, pending, approved }) => (
            <tr key={f.id}><td><Link href={`/ingest/${f.id}`}>{f.filename}</Link></td><td className="uppercase">{f.fileType}</td><td>{f.mdaId ? lk.byId.get(f.mdaId)?.name : "–"}</td>
              <td><StatusChip tone={f.visibility === "public" ? "green" : "slate"}>{f.visibility}</StatusChip></td>
              <td><StatusChip tone={f.status === "failed" ? "red" : f.status === "extracted" ? "blue" : "amber"}>{f.status}</StatusChip></td>
              <td className="r">{pending}</td><td className="r">{approved}</td><td>{fmtDateTime(f.createdAt, s.profile.timezone)}</td></tr>
          ))}</tbody>
        </table>
      </Card>
    </div>
  );
}
