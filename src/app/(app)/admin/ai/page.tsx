import { desc, sql, gte } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { mustCan } from "@/lib/auth";
import { aiStatus } from "@/lib/ai/replicate";
import { fmtDateTime, daysAgo } from "@/lib/format";
import { Card, PageHeader, Notice, Kpi } from "@/components/ui";
import { saveAi, reindexSearch } from "@/app/actions/admin";
import { ChartColumn, Cpu, History, Sparkles } from "lucide-react";

export const metadata = { title: "AI settings" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  await mustCan("settings.manage");
  const sp = await searchParams;
  const { s } = await pageCtx();
  const st = await aiStatus();
  const since = daysAgo(30);
  const byKind = await db.select({ kind: schema.aiJobs.kind, n: sql<number>`count(*)::int`, cost: sql<string>`coalesce(sum(${schema.aiJobs.costUsd}),0)`, failed: sql<number>`count(*) filter (where ${schema.aiJobs.status} = 'failed')::int` }).from(schema.aiJobs).where(gte(schema.aiJobs.createdAt, since)).groupBy(schema.aiJobs.kind);
  const recent = await db.select().from(schema.aiJobs).orderBy(desc(schema.aiJobs.createdAt)).limit(25);
  const sugg = await db.select({ status: schema.aiSuggestions.status, n: sql<number>`count(*)::int` }).from(schema.aiSuggestions).groupBy(schema.aiSuggestions.status);
  const a = s.ai;
  return (
    <div>
      <PageHeader icon={Sparkles} title="AI assistance" subtitle="Optional. Without an API key every feature falls back to rules and manual work. AI output is always a suggestion that a person accepts or rejects." />
      {sp.msg && <div className="mb-3"><Notice tone="ok">{one(sp.msg)}</Notice></div>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Kpi label="API key" value={st.configured ? "Configured" : "Not set"} sub="REPLICATE_API_TOKEN environment variable" href="/admin/ai" tone={st.configured ? "good" : "warn"} />
        <Kpi label="Spend this month" value={`$${st.spend.toFixed(2)}`} sub={`of $${st.budget.toFixed(2)} budget`} href="/admin/audit?entity=ai" />
        <Kpi label="Status" value={st.available ? "Available" : "Off"} sub={!a.enabled ? "disabled in settings" : st.spend >= st.budget ? "budget reached" : st.configured ? "ready" : "rules only"} href="/admin/ai" tone={st.available ? "good" : "warn"} />
        <Kpi label="Suggestions decided" value={`${sugg.filter((x) => x.status !== "pending").reduce((t, x) => t + x.n, 0)} / ${sugg.reduce((t, x) => t + x.n, 0)}`} sub="accepted or rejected by a person" href="/feedback" />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card icon={Cpu} tone="violet" title="Models and budget">
          <form action={saveAi} className="space-y-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={a.enabled} /> AI features enabled</label>
            <div><label className="label">Text model (narratives, triage, Q&amp;A wording, document mapping)</label><input name="text" defaultValue={a.models.text} placeholder="owner/model or owner/model:version" className="input py-1 font-mono" /></div>
            <div><label className="label">Fast model (routing questions, short classifications)</label><input name="fast" defaultValue={a.models.fast} className="input py-1 font-mono" /></div>
            <div><label className="label">Vision model (photo captions and checks)</label><input name="vision" defaultValue={a.models.vision} className="input py-1 font-mono" /></div>
            <div><label className="label">Embedding model (smart search; optional, 768-dimension output)</label><input name="embed" defaultValue={a.models.embed} placeholder="owner/model" className="input py-1 font-mono" /></div>
            <div className="grid grid-cols-2 gap-2"><div><label className="label">Monthly budget (USD)</label><input name="monthlyBudgetUsd" type="number" step="0.5" defaultValue={a.monthlyBudgetUsd} className="input py-1" /></div><div><label className="label">Estimated cost per second (USD)</label><input name="costPerSecondUsd" type="number" step="0.0001" defaultValue={a.costPerSecondUsd} className="input py-1" /></div></div>
            <button className="btn-primary btn-sm">Save</button>
            <p className="text-xs muted">Leave a model empty to turn that feature off. Every call is logged in the audit trail with its estimated cost.</p>
          </form>
          <form action={reindexSearch} className="mt-3 flex items-center gap-2 text-sm"><button className="btn-soft btn-sm">Rebuild search index</button><span className="text-xs muted">Run after changing the embedding model.</span></form>
        </Card>
        <Card icon={ChartColumn} tone="sky" title="Last 30 days">
          <table className="tbl"><thead><tr><th>Feature</th><th className="r">Calls</th><th className="r">Failed</th><th className="r">Cost (USD)</th></tr></thead><tbody>{byKind.map((k) => <tr key={k.kind}><td>{k.kind}</td><td className="r">{k.n}</td><td className="r">{k.failed}</td><td className="r">{Number(k.cost).toFixed(4)}</td></tr>)}</tbody></table>
          {!byKind.length && <p className="text-sm muted">No AI calls yet.</p>}
        </Card>
      </div>
      <Card icon={History} tone="slate" className="mt-4" title="Recent calls">
        <table className="tbl"><thead><tr><th>When</th><th>Feature</th><th>Model</th><th>Status</th><th className="r">Cost</th><th>Record</th></tr></thead>
          <tbody>{recent.map((j) => <tr key={j.id}><td className="text-xs">{fmtDateTime(j.createdAt, s.profile.timezone)}</td><td>{j.kind}</td><td className="font-mono text-xs">{j.model}</td><td>{j.status}{j.error ? <span className="text-xs text-red-700"> {j.error.slice(0, 80)}</span> : null}</td><td className="r">{j.costUsd.toFixed(4)}</td><td className="text-xs">{j.entityType}</td></tr>)}</tbody></table>
      </Card>
    </div>
  );
}
