import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { performance } from "@/lib/budget-math";
import { pct, fmtDate } from "@/lib/format";
import { toQuery } from "@/lib/drill";
import { Card, PageHeader, Kpi } from "@/components/ui";
import SourceNote from "@/components/SourceNote";
import { Banknote, HardHat, Receipt, Wallet } from "lucide-react";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, lk, money } = await pageCtx();
  const [row] = await db.select({ l: schema.budgetLines, fy: schema.fiscalYears }).from(schema.budgetLines).innerJoin(schema.fiscalYears, eq(schema.fiscalYears.id, schema.budgetLines.fiscalYearId)).where(and(eq(schema.budgetLines.id, id), eq(schema.budgetLines.lifecycle, "published"), eq(schema.fiscalYears.published, true)));
  if (!row) notFound();
  const { l } = row;
  const [rel, exp, projs] = await Promise.all([
    db.select().from(schema.budgetReleases).where(eq(schema.budgetReleases.budgetLineId, id)).orderBy(asc(schema.budgetReleases.date)),
    db.select().from(schema.expenditures).where(eq(schema.expenditures.budgetLineId, id)).orderBy(asc(schema.expenditures.date)),
    db.select().from(schema.projects).where(and(eq(schema.projects.budgetLineId, id), eq(schema.projects.lifecycle, "published"))),
  ]);
  const released = rel.reduce((a, x) => a + x.amount, 0), spent = exp.reduce((a, x) => a + x.amount, 0);
  const pf = performance({ appropriation: l.appropriation, revised: l.revised, released, spent });
  const ex = "/open-data/explore";
  const f = { fy: l.fiscalYearId, mda: l.mdaId };
  return (
    <div>
      <PageHeader icon={Wallet} crumbs={<nav className="mb-2 text-sm"><Link href="/open-data">Open data</Link> › <Link href={`${ex}/budget.revised${toQuery({ fy: l.fiscalYearId })}`}>{row.fy.label}</Link> › <Link href={`${ex}/budget.revised${toQuery(f)}`}>{lk.byId.get(l.mdaId)?.name}</Link></nav>} title={`${l.code} · ${l.description}`}
        subtitle={<>{l.programmeId ? lk.byId.get(l.programmeId)?.name : ""} · {l.econClassId ? lk.byId.get(l.econClassId)?.name : ""} · {l.areaId ? lk.byId.get(l.areaId)?.name : "statewide"}</>} />
      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi label="Appropriation" value={money(l.appropriation)} href={`${ex}/budget.appropriation${toQuery(f)}`} />
        <Kpi label="Working budget" value={money(l.revised ?? l.appropriation)} href={`${ex}/budget.revised${toQuery(f)}`} />
        <Kpi label="Released" value={money(released)} sub={`${pct(pf.releaseRate)} of budget`} href="#releases" />
        <Kpi label="Spent" value={money(spent)} sub={`${pct(pf.performance)} performance`} href="#spending" />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card icon={Banknote} tone="green" title="Releases" id="releases"><table className="tbl"><thead><tr><th>Date</th><th>Quarter</th><th className="r">Amount</th></tr></thead><tbody>{rel.map((x) => <tr key={x.id}><td>{fmtDate(x.date, s.profile.timezone)}</td><td>Q{x.quarter}</td><td className="r">{money(x.amount)}</td></tr>)}<tr className="font-semibold"><td colSpan={2}>Total</td><td className="r">{money(released)}</td></tr></tbody></table></Card>
        <Card icon={Receipt} tone="accent" title="Spending" id="spending"><table className="tbl"><thead><tr><th>Date</th><th>Description</th><th className="r">Amount</th></tr></thead><tbody>{exp.map((x) => <tr key={x.id}><td>{fmtDate(x.date, s.profile.timezone)}</td><td>{x.description}</td><td className="r">{money(x.amount)}</td></tr>)}<tr className="font-semibold"><td colSpan={2}>Total</td><td className="r">{money(spent)}</td></tr></tbody></table></Card>
      </div>
      {projs.length > 0 && <Card icon={HardHat} tone="brand" className="mt-4" title="Projects funded from this line"><ul className="text-sm">{projs.map((p) => <li key={p.id}><Link href={`/open-data/projects/${p.id}`}>{p.code} · {p.title}</Link></li>)}</ul></Card>}
      <div className="mt-2"><SourceNote fileId={l.sourceFileId} sourceRef={l.sourceRef} publicView /></div>
    </div>
  );
}
