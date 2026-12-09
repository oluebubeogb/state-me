import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { performance } from "@/lib/budget-math";
import { pct, fmtDate } from "@/lib/format";
import { Card, PageHeader, LifecycleBadge } from "@/components/ui";
import LifecycleActions from "@/components/LifecycleActions";
import SourceNote from "@/components/SourceNote";
import Breadcrumbs from "@/components/Breadcrumbs";
import { breadcrumbs } from "@/lib/drill";
import { inScope } from "@/lib/rbac";
import { Banknote, HardHat, ListChecks, Receipt, Wallet } from "lucide-react";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, lk, v, ctx, money } = await pageCtx();
  const [l] = await db.select().from(schema.budgetLines).where(eq(schema.budgetLines.id, id));
  if (!l || !inScope(v!.actor, { mdaId: l.mdaId, areaPath: l.areaId ? lk.areaById.get(l.areaId)?.path : null })) notFound();
  const [rels, exps, projs] = await Promise.all([
    db.select().from(schema.budgetReleases).where(eq(schema.budgetReleases.budgetLineId, id)),
    db.select().from(schema.expenditures).where(eq(schema.expenditures.budgetLineId, id)),
    db.select({ id: schema.projects.id, code: schema.projects.code, title: schema.projects.title }).from(schema.projects).where(eq(schema.projects.budgetLineId, id)),
  ]);
  const p = performance({ appropriation: l.appropriation, revised: l.revised, released: rels.reduce((a, r) => a + r.amount, 0), spent: exps.reduce((a, r) => a + r.amount, 0) });
  const f = { fy: l.fiscalYearId, ...(l.sectorId ? { sector: l.sectorId } : {}), mda: l.mdaId, ...(l.programmeId ? { programme: l.programmeId } : {}) };
  return (
    <div>
      <PageHeader icon={Wallet} crumbs={<Breadcrumbs crumbs={[...breadcrumbs(f, ctx, `${s.profile.name} budget`), { label: l.code, filters: f }]} base="/explore/budget.revised" />}
        title={`${l.code} · ${l.description}`} subtitle={<span className="inline-flex flex-wrap items-center gap-2"><LifecycleBadge l={l.lifecycle} /> {lk.byId.get(l.mdaId)?.name} · {l.econClassId ? lk.byId.get(l.econClassId)?.name : ""} · {l.areaId ? lk.byId.get(l.areaId)?.name : "Statewide"}</span>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        {[["Appropriation", money(p.appropriation)], ["Working budget", money(p.budget)], ["Released", `${money(p.released)} (${pct(p.releaseRate)})`], ["Spent", money(p.spent)], ["Performance", pct(p.performance, 1)]].map(([a, b]) => <div key={a} className="card p-3"><div className="label">{a}</div><div className="text-lg font-bold num">{b}</div></div>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card icon={Banknote} tone="green" title="Releases (source records)"><table className="tbl"><thead><tr><th>Date</th><th>Quarter</th><th>Reference</th><th className="r">Amount</th></tr></thead><tbody>{rels.sort((a, b) => a.date.localeCompare(b.date)).map((r) => <tr key={r.id}><td>{fmtDate(r.date)}</td><td>Q{r.quarter}</td><td>{r.reference}</td><td className="r">{money(r.amount)}</td></tr>)}</tbody><tfoot><tr><td colSpan={3}>Total</td><td className="r">{money(p.released)}</td></tr></tfoot></table></Card>
        <Card icon={Receipt} tone="accent" title="Expenditure (source records)"><table className="tbl"><thead><tr><th>Date</th><th>Quarter</th><th>Reference</th><th className="r">Amount</th></tr></thead><tbody>{exps.sort((a, b) => a.date.localeCompare(b.date)).map((r) => <tr key={r.id}><td>{fmtDate(r.date)}</td><td>Q{r.quarter}</td><td>{r.reference}{r.projectId ? <> · <Link href={`/projects/${r.projectId}`}>project</Link></> : null}</td><td className="r">{money(r.amount)}</td></tr>)}</tbody><tfoot><tr><td colSpan={3}>Total</td><td className="r">{money(p.spent)}</td></tr></tfoot></table></Card>
        {projs.length > 0 && <Card icon={HardHat} tone="brand" title="Projects funded from this line"><ul className="text-sm">{projs.map((x) => <li key={x.id}><Link href={`/projects/${x.id}`}>{x.code} · {x.title}</Link></li>)}</ul></Card>}
        <Card icon={ListChecks} tone="slate" title="Lifecycle & source"><LifecycleActions type="budget_line" id={l.id} item={{ lifecycle: l.lifecycle, prevLifecycle: l.prevLifecycle, mdaId: l.mdaId }} /><div className="mt-3"><SourceNote fileId={l.sourceFileId} sourceRef={l.sourceRef} /></div></Card>
      </div>
    </div>
  );
}
