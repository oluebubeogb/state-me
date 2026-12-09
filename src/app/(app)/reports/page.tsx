import Link from "next/link";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { can } from "@/lib/rbac";
import { NARRATIVE_LABEL, type NarrativeKind } from "@/lib/narratives";
import { REPORTS } from "@/lib/exports";
import { fmtDateTime } from "@/lib/format";
import { requireViewer } from "@/lib/auth";
import { Card, PageHeader, LifecycleBadge } from "@/components/ui";
import { draftNarrativeAction } from "@/app/actions/ai";
import { FileText, Library, PenLine } from "lucide-react";

export const metadata = { title: "Reports" };
export default async function Page() {
  const v = await requireViewer();
  const { s, lk } = await pageCtx();
  const ns = (await db.select().from(schema.narratives).orderBy(desc(schema.narratives.createdAt))).filter((n) => n.lifecycle !== "trashed");
  const fy = lk.fys.find((y) => y.isCurrent) ?? lk.fys[0];
  return (
    <div>
      <PageHeader icon={FileText} title="Reports" subtitle="Standard reports as PDF or Excel, and narrative drafts that a person edits and approves before they are published." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card icon={FileText} title="Standard reports">
          <table className="tbl"><tbody>{Object.entries(REPORTS).map(([k, l]) => (
            <tr key={k}><td>{l}</td><td className="r whitespace-nowrap"><a href={`/api/export/${k}?format=pdf&fy=${fy?.id ?? ""}`} className="btn-soft btn-sm">PDF</a> <a href={`/api/export/${k}?format=xlsx&fy=${fy?.id ?? ""}`} className="btn-soft btn-sm">Excel</a></td></tr>
          ))}</tbody></table>
          <p className="mt-2 text-xs muted">Figures in exports come from the same queries as the dashboards, scoped to your access, for {fy?.label}.</p>
        </Card>
        {can(v.actor, "content.edit") && (
          <Card icon={PenLine} tone="violet" title="Draft a narrative">
            <form action={draftNarrativeAction} className="space-y-2 text-sm">
              <div><label className="label">Type</label><select name="kind" className="input py-1">{Object.entries(NARRATIVE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              <div><label className="label">Period</label><input name="period" defaultValue={fy?.label} className="input py-1" /></div>
              <div><label className="label">MDA (optional)</label><select name="mda" className="input py-1" defaultValue={v.actor.mdaId ?? ""}><option value="">Whole state</option>{lk.mdas.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
              <button className="btn-primary btn-sm">Generate draft</button>
              <p className="text-xs muted">The draft is built from database figures. When an AI model is configured it rewrites the wording using only those figures. Drafts are never published automatically.</p>
            </form>
          </Card>
        )}
      </div>
      <Card icon={Library} tone="slate" className="mt-4" title="Narratives">
        <table className="tbl"><thead><tr><th>Narrative</th><th>Period</th><th>Scope</th><th>Written by</th><th>Updated</th><th>Status</th></tr></thead>
          <tbody>{ns.map((n) => <tr key={n.id}><td><Link href={`/reports/${n.id}`} className="drill">{NARRATIVE_LABEL[n.kind as NarrativeKind] ?? n.kind}</Link></td><td>{n.period}</td><td>{n.scope.mda ? lk.byId.get(n.scope.mda)?.name : "State"}</td><td>{n.source === "ai" ? "AI draft" : "Rules draft"}</td><td className="text-xs">{fmtDateTime(n.updatedAt, s.profile.timezone)}</td><td><LifecycleBadge l={n.lifecycle} /></td></tr>)}</tbody></table>
      </Card>
    </div>
  );
}
