import Link from "next/link";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { can, inScope } from "@/lib/rbac";
import { LIFECYCLES, LIFECYCLE_LABEL, type Lifecycle } from "@/lib/lifecycle";
import type { ContentType } from "@/lib/lifecycle-server";
import { NARRATIVE_LABEL, type NarrativeKind } from "@/lib/narratives";
import { fmtDateTime } from "@/lib/format";
import { requireViewer } from "@/lib/auth";
import { Card, PageHeader, Notice, Empty } from "@/components/ui";
import LifecycleActions from "@/components/LifecycleActions";
import { Library } from "lucide-react";

export const metadata = { title: "Content" };
interface Row { type: ContentType; id: string; title: string; kind: string; lifecycle: Lifecycle; prevLifecycle: Lifecycle | null; mdaId: string | null; href: string; at: Date | null; generated: boolean }
const TYPE_LABEL: Record<ContentType, string> = { content_item: "Content", project: "Project", budget_line: "Budget line", indicator_actual: "Indicator value", evaluation: "Evaluation", narrative: "Narrative", story: "Story", me_report: "M&E report" };

export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const v = await requireViewer();
  const { s, lk } = await pageCtx();
  const state = (one(sp.state) || "draft") as Lifecycle;
  const type = one(sp.type) as ContentType | "";
  const [ci, pr, bl, ia, ev, na, st, inds, mr] = await Promise.all([
    db.select().from(schema.contentItems), db.select().from(schema.projects), db.select().from(schema.budgetLines), db.select().from(schema.indicatorActuals),
    db.select().from(schema.evaluations), db.select().from(schema.narratives), db.select().from(schema.stories), db.select({ id: schema.indicators.id, code: schema.indicators.code, mdaId: schema.indicators.mdaId }).from(schema.indicators), db.select().from(schema.meReports),
  ]);
  const indBy = new Map(inds.map((i) => [i.id, i]));
  const rows: Row[] = [
    ...ci.map((c) => ({ type: "content_item" as const, id: c.id, title: c.title, kind: c.kind.replace(/_/g, " "), lifecycle: c.lifecycle, prevLifecycle: c.prevLifecycle, mdaId: c.mdaId, href: `/content/${c.id}`, at: c.updatedAt, generated: !!c.sourceFileId })),
    ...pr.map((p) => ({ type: "project" as const, id: p.id, title: `${p.code} · ${p.title}`, kind: "project", lifecycle: p.lifecycle, prevLifecycle: p.prevLifecycle, mdaId: p.mdaId, href: `/projects/${p.id}`, at: p.updatedAt, generated: !!p.sourceFileId })),
    ...bl.map((b) => ({ type: "budget_line" as const, id: b.id, title: `${b.code} · ${b.description}`, kind: "budget line", lifecycle: b.lifecycle, prevLifecycle: b.prevLifecycle, mdaId: b.mdaId, href: `/budget/lines/${b.id}`, at: b.updatedAt, generated: !!b.sourceFileId })),
    ...ia.map((a) => ({ type: "indicator_actual" as const, id: a.id, title: `${indBy.get(a.indicatorId)?.code ?? ""} ${a.period} ${Object.values(a.dimension).join("/")} = ${a.value}`, kind: "indicator value", lifecycle: a.lifecycle, prevLifecycle: a.prevLifecycle, mdaId: indBy.get(a.indicatorId)?.mdaId ?? null, href: `/results/indicators/${a.indicatorId}#values`, at: a.submittedAt ?? null, generated: !!a.sourceFileId })),
    ...ev.map((e) => ({ type: "evaluation" as const, id: e.id, title: e.title, kind: "evaluation", lifecycle: e.lifecycle, prevLifecycle: e.prevLifecycle, mdaId: e.mdaId, href: `/evaluations/${e.id}`, at: e.createdAt, generated: !!e.sourceFileId })),
    ...na.map((n) => ({ type: "narrative" as const, id: n.id, title: `${NARRATIVE_LABEL[n.kind as NarrativeKind] ?? n.kind} · ${n.period}`, kind: "narrative", lifecycle: n.lifecycle, prevLifecycle: n.prevLifecycle, mdaId: n.scope.mda ?? null, href: `/reports/${n.id}`, at: n.updatedAt, generated: n.source === "ai" })),
    ...st.map((x) => ({ type: "story" as const, id: x.id, title: x.title, kind: `story · ${x.kind.replace(/_/g, " ")}`, lifecycle: x.lifecycle, prevLifecycle: x.prevLifecycle, mdaId: x.mdaId, href: `/newsroom/${x.id}`, at: x.updatedAt, generated: x.source !== "manual" })),
    ...mr.map((x) => ({ type: "me_report" as const, id: x.id, title: x.title, kind: `M&E report · ${x.periodType}`, lifecycle: x.lifecycle, prevLifecycle: x.prevLifecycle, mdaId: x.mdaId, href: `/publications/${x.id}`, at: x.updatedAt, generated: false })),
  ].filter((r) => inScope(v.actor, { mdaId: r.mdaId }) || !r.mdaId);
  const list = rows.filter((r) => r.lifecycle === state && (!type || r.type === type)).sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0)).slice(0, 300);
  const q = (st: string, ty: string) => `/content?state=${st}${ty ? `&type=${ty}` : ""}`;
  return (
    <div>
      <PageHeader icon={Library} title="Content and lifecycle" subtitle="One workflow for everything: draft → in review → published → archived, plus trash with restore and permanent delete. Generated items always start as drafts." actions={can(v.actor, "content.edit") && <Link href="/content/new" className="btn-primary btn-sm">New content</Link>} />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      {sp.msg && <div className="mb-3"><Notice tone="ok">{one(sp.msg)}</Notice></div>}
      <div className="mb-2 flex flex-wrap gap-1">{LIFECYCLES.map((l) => <Link key={l} href={q(l, type)} className={`chip ${l === state ? "bg-brand text-white" : "bg-slate-100 text-slate-700"} no-underline`}>{LIFECYCLE_LABEL[l]} ({rows.filter((r) => r.lifecycle === l && (!type || r.type === type)).length})</Link>)}</div>
      <div className="mb-3 flex flex-wrap gap-2 text-sm"><Link href={q(state, "")} className={!type ? "font-bold" : ""}>All types</Link>{(Object.keys(TYPE_LABEL) as ContentType[]).map((t) => <Link key={t} href={q(state, t)} className={type === t ? "font-bold" : ""}>{TYPE_LABEL[t]} ({rows.filter((r) => r.lifecycle === state && r.type === t).length})</Link>)}</div>
      <Card className="overflow-x-auto">
        {!list.length ? <Empty>Nothing in {LIFECYCLE_LABEL[state].toLowerCase()}.</Empty> : <table className="tbl"><thead><tr><th>Item</th><th>Type</th><th>MDA</th><th>Updated</th><th>Actions</th></tr></thead>
          <tbody>{list.map((r) => <tr key={r.type + r.id}><td><Link href={r.href} className="drill">{r.title}</Link>{r.generated && <span className="ml-1 chip bg-violet-100 text-violet-800">from upload/AI</span>}</td><td className="text-xs">{r.kind}</td><td className="text-xs">{r.mdaId ? lk.byId.get(r.mdaId)?.name : "–"}</td><td className="text-xs">{fmtDateTime(r.at, s.profile.timezone)}</td><td><LifecycleActions type={r.type} id={r.id} item={{ lifecycle: r.lifecycle, prevLifecycle: r.prevLifecycle, mdaId: r.mdaId }} back={q(state, type)} /></td></tr>)}</tbody></table>}
      </Card>
    </div>
  );
}
