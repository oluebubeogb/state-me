import Link from "next/link";
import { pageCtx, one, type Sp } from "@/lib/page";
import { trackReport } from "@/lib/citizen";
import { fmtDateTime } from "@/lib/format";
import { Card, PageHeader, StatusChip, Timeline } from "@/components/ui";
import { MessageSquareText, Search } from "lucide-react";

export const metadata = { title: "Track a report" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const code = one((await searchParams).code).trim();
  const { s } = await pageCtx();
  const t = code ? await trackReport(code) : null;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader icon={Search} title="Track a report" subtitle="Enter the code you received when you sent your report." />
      <form className="mb-4 flex gap-2"><input name="code" defaultValue={code} placeholder="XXXX-XXXX" className="input font-mono uppercase" required /><button className="btn-primary">Track</button></form>
      {code && !t && <p className="text-sm text-red-700">No report found with that code.</p>}
      {t && (
        <Card icon={MessageSquareText} tone="violet" title={t.title} actions={<StatusChip tone={t.status === "resolved" || t.status === "closed" ? "green" : "blue"}>{t.status.replace("_", " ")}</StatusChip>}>
          <div className="text-sm muted">{t.category} · received {fmtDateTime(t.createdAt, s.profile.timezone)}{t.mdaName ? ` · handled by ${t.mdaName}` : ""}</div>
          {t.description && <p className="mt-2 text-sm">{t.description}</p>}
          <div className="mt-3"><Timeline items={t.updates.map((u, i) => ({ key: String(i), when: `${fmtDateTime(u.createdAt, s.profile.timezone)}${u.status ? ` · ${u.status.replace("_", " ")}` : ""}`, body: u.note }))} /></div>
          <p className="mt-3 text-xs muted"><Link href="/report">Send another report</Link></p>
        </Card>
      )}
    </div>
  );
}
