import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { projectScope, visitsFor } from "@/lib/projects";
import { expectedProgress, financialProgress, projectRag } from "@/lib/budget-math";
import { breadcrumbs, toQuery } from "@/lib/drill";
import { fmtDate, fmtDateTime, pct } from "@/lib/format";
import { can, canOn, inScope } from "@/lib/rbac";
import type { VisitCheckPayload } from "@/lib/ai/features";
import { Card, PageHeader, Progress, RagBadge, StatusChip, Notice, Kpi } from "@/components/ui";
import { CalendarDays, Coins, Gauge, Receipt, PenLine, HardHat, Camera, History, ListChecks, MapPin, MessageSquareText, Milestone } from "lucide-react";
import { projectPhotos, stageTimeline } from "@/lib/media-access";
import { listStories } from "@/lib/stories";
import { PageSummary, ProjectImagery, StoryRow } from "@/components/v2/blocks";
import { draftStoryAction } from "@/app/actions/stories";
import Breadcrumbs from "@/components/Breadcrumbs";
import LifecycleActions from "@/components/LifecycleActions";
import SourceNote from "@/components/SourceNote";
import MapView from "@/components/MapView";
import { RAG_COLORS } from "@/lib/rag-colors";
import { addPaymentAction, decideSuggestion, reviewVisitAction, runVisitCheck, updateMilestone, updateProject } from "@/app/actions/projects";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { s, lk, v, ctx, money } = await pageCtx();
  const sc = await projectScope(id);
  if (!sc || !inScope(v!.actor, { mdaId: sc.p.mdaId, areaPath: sc.path })) notFound();
  const p = sc.p;
  const [ms, pays, visits, contractor, reports, anomalies, history] = await Promise.all([
    db.select().from(schema.milestones).where(eq(schema.milestones.projectId, id)).orderBy(asc(schema.milestones.sortOrder)),
    db.select().from(schema.payments).where(eq(schema.payments.projectId, id)).orderBy(asc(schema.payments.date)),
    visitsFor(id),
    p.contractorId ? db.select().from(schema.contractors).where(eq(schema.contractors.id, p.contractorId)).then((r) => r[0]) : null,
    db.select().from(schema.citizenReports).where(eq(schema.citizenReports.projectId, id)),
    db.select().from(schema.anomalies).where(eq(schema.anomalies.projectId, id)),
    db.select({ a: schema.auditLog, who: schema.users.displayName }).from(schema.auditLog).leftJoin(schema.users, eq(schema.users.id, schema.auditLog.actorId)).where(and(eq(schema.auditLog.entityType, "project"), eq(schema.auditLog.entityId, id))).orderBy(desc(schema.auditLog.at)).limit(8),
  ]);
  const visitIds = visits.map((x) => x.v.id);
  const checks = visitIds.length ? (await db.select().from(schema.aiSuggestions).where(and(eq(schema.aiSuggestions.kind, "visit.check")))).filter((x) => visitIds.includes(x.entityId) && x.status !== "rejected") : [];
  const contractors = await db.select().from(schema.contractors).orderBy(asc(schema.contractors.name));
  const paid = pays.filter((x) => x.status === "paid").reduce((a, x) => a + x.amount, 0);
  const certified = pays.reduce((a, x) => a + x.amount, 0);
  const fin = financialProgress(paid, p.contractSum);
  const rag = projectRag(p, s.rules);
  const exp = expectedProgress(p.startDate, p.endDate);
  const f = { ...(p.sectorId ? { sector: p.sectorId } : {}), mda: p.mdaId, ...(sc.path ? { area: sc.path.split("/").filter(Boolean)[0] } : {}) };
  const canEdit = canOn(v!.actor, "project.edit", { mdaId: p.mdaId, areaPath: sc.path });
  const canVerify = canOn(v!.actor, "visit.verify", { mdaId: p.mdaId, areaPath: sc.path });
  const area = p.areaId ? lk.areaById.get(p.areaId) : null;
  const [photos, stories] = await Promise.all([projectPhotos(p.id, false), listStories({ publicOnly: false, projectId: p.id, limit: 3, actor: v!.actor })]);
  return (
    <div>
      <PageHeader icon={HardHat} crumbs={<Breadcrumbs crumbs={[...breadcrumbs(f, ctx, "All projects"), { label: p.code, filters: f }]} base="/explore/projects.count" />}
        title={`${p.code} · ${p.title}`}
        subtitle={<span className="inline-flex flex-wrap items-center gap-2"><RagBadge rag={rag} /><StatusChip>{p.status}</StatusChip><Link href={`/dashboard/mda/${p.mdaId}`}>{lk.byId.get(p.mdaId)?.name}</Link>{area && <>· <Link href={`/dashboard/area/${area.path.split("/").filter(Boolean)[0]}`}>{ctx.areaChain(area.id).map((x) => x.name.replace(/ \(.*\)$/, "")).join(" › ")}</Link></>}</span>}
        actions={can(v?.actor, "visit.create") ? <Link href={`/field?project=${p.id}`} className="btn-primary btn-sm">New site visit</Link> : undefined} />
      {anomalies.filter((a) => a.status !== "dismissed").map((a) => <div key={a.id} className="mb-2"><Notice tone={a.severity === "high" ? "error" : "warn"}><b>Flag ({a.rule.replace(/_/g, " ")}):</b> {a.message} <Link href="/anomalies">Review</Link></Notice></div>)}
      {sp.err && <div className="mb-3"><Notice tone="error">{sp.err}</Notice></div>}
      {sp.msg && <div className="mb-3"><Notice tone="ok">{sp.msg}</Notice></div>}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi icon={Receipt} label="Contract sum" value={money(p.contractSum)} href={`/explore/projects.contract${toQuery(f)}`} caption={contractor?.name ? `Contractor: ${contractor.name}.` : "No contractor recorded yet."} />
        <Kpi icon={Coins} tone="accent" label="Paid" value={money(paid)} href="#payments" caption={`${money(certified)} certified; ${Math.round(fin)} of every 100 in the contract paid.`} meter={{ pct: fin, color: "var(--accent)" }} />
        <Kpi icon={Gauge} tone={rag === "red" ? "red" : rag === "amber" ? "amber" : "green"} label="Verified progress" value={`${Math.round(p.physicalProgress)}%`} href="#visits" caption={fin > p.physicalProgress + 10 ? "Payments are running ahead of verified work." : "Payments follow verified work."} meter={{ pct: p.physicalProgress, color: RAG_COLORS[rag] }} />
        <Kpi icon={CalendarDays} tone="sky" label="Schedule" value={exp == null ? "–" : `${pct(exp)} expected`} href="#milestones" caption={`${fmtDate(p.startDate)} → ${fmtDate(p.endDate)}. Last progress ${fmtDate(p.lastProgressAt?.toISOString() ?? null)}.`} />
      </div>
      <div className="mb-6"><PageSummary page="project" id={p.id} publicOnly={false} actor={v!.actor} back={`/projects/${p.id}`} /></div>
      {photos.length > 0 && <div className="panel mb-6 p-5 md:p-7"><ProjectImagery photos={photos} tz={s.profile.timezone} timeline={stageTimeline(photos)} publicNote={false} /><p className="mt-4 text-[12.5px] muted2">Staff see every photo with its original metadata. The public sees only photos from verified visits, as copies with location data removed, once the project is published.</p></div>}
      <div className="mb-6">
        <StoryRow stories={stories} publicOnly={false} title="Project stories" empty={<div className="panel flex flex-wrap items-center gap-3 p-5"><span className="ic tone-amber h-10 w-10"><HardHat size={18} /></span><div className="min-w-0 flex-1"><div className="font-semibold">No stories yet</div><div className="text-[13.5px] muted2">Turn the visits and photos into a before-and-after story for the public site.</div></div>{canEdit && <form action={draftStoryAction}><input type="hidden" name="fromType" value="project" /><input type="hidden" name="fromId" value={p.id} /><input type="hidden" name="back" value={`/projects/${p.id}`} /><button className="btn2 btn2-soft min-h-[38px] text-[13.5px]"><PenLine size={14} />Draft a story</button></form>}</div>} />
        {stories.length > 0 && canEdit && <form action={draftStoryAction} className="mt-3"><input type="hidden" name="fromType" value="project" /><input type="hidden" name="fromId" value={p.id} /><input type="hidden" name="back" value={`/projects/${p.id}`} /><button className="btn2 btn2-soft min-h-[36px] text-[13px]"><PenLine size={14} />Draft another story</button></form>}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card icon={Camera} tone="sky" title="Site visits" id="visits">
            {!visits.length && <p className="text-sm muted">No visits yet.</p>}
            <div className="space-y-4">
              {visits.map(({ v: vis, officer, photos }) => {
                const ck = checks.find((c) => c.entityId === vis.id);
                const payload = ck?.payload as VisitCheckPayload | undefined;
                return (
                  <div key={vis.id} className="rounded-2xl bg-[var(--brand-mist)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span><b>{fmtDateTime(vis.visitedAt, s.profile.timezone)}</b> · {officer ?? "Unknown officer"} · reported <b>{vis.physicalProgress ?? "–"}%</b> built</span>
                      <StatusChip tone={vis.status === "verified" ? "green" : vis.status === "rejected" ? "red" : "amber"}>{vis.status}</StatusChip>
                    </div>
                    <p className="mt-1 text-sm text-slate-700">{vis.observations}</p>
                    {vis.issues && <p className="text-sm text-amber-800">Issues: {vis.issues}</p>}
                    <p className="text-xs muted">GPS {vis.lat?.toFixed(5)}, {vis.lng?.toFixed(5)} (±{Math.round(vis.accuracyM ?? 0)} m){vis.reviewNote ? ` · Review note: ${vis.reviewNote}` : ""}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {photos.map((ph) => {
                        const c = payload?.photos.find((x) => x.mediaId === ph.id);
                        const bad = c && (c.reusedFrom || c.farFromSite || c.oldPhoto || c.matchesProject === false);
                        return (
                          <a key={ph.id} href={`/api/media/${ph.key}`} target="_blank" className={`block w-40 overflow-hidden rounded-lg border-2 no-underline ${bad ? "border-red-400" : "border-transparent"}`}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`/api/media/${ph.thumbKey ?? ph.key}`} alt={c?.caption ?? ph.caption ?? "Site photo"} className="h-28 w-40 object-cover" />
                            <span className="block px-1 py-0.5 text-[11px] text-slate-600">{c?.caption ?? (ph.lat ? `${ph.lat.toFixed(4)}, ${ph.lng?.toFixed(4)}` : "no GPS")}{c?.reusedFrom ? " · ⚠ reused photo" : ""}{c?.farFromSite ? ` · ⚠ ${Math.round((c.distanceM ?? 0) / 1000)} km from site` : ""}{c?.oldPhoto ? " · ⚠ old photo" : ""}{c?.matchesProject === false ? " · ⚠ may not match project" : ""}</span>
                          </a>
                        );
                      })}
                    </div>
                    {payload && (
                      <div className="mt-2 rounded-md bg-slate-50 p-2 text-xs">
                        <b>Automated check ({ck!.source === "ai" ? "AI + rules" : "rules"}):</b> {payload.summary}
                        {payload.progressFlags.length > 0 && <ul className="mt-1 list-disc pl-4">{payload.progressFlags.map((x) => <li key={x}>{x}</li>)}</ul>}
                        {ck!.status === "pending" && <form action={decideSuggestion} className="mt-1 flex gap-2"><input type="hidden" name="id" value={ck!.id} /><input type="hidden" name="back" value={`/projects/${p.id}#visits`} /><button name="decision" value="accepted" className="btn-soft btn-sm">Agree with flags</button><button name="decision" value="rejected" className="btn-soft btn-sm">Dismiss</button></form>}
                        {ck!.status !== "pending" && <span className="ml-1 muted">({ck!.status} by a reviewer)</span>}
                      </div>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {can(v?.actor, "ai.use") && <form action={runVisitCheck}><input type="hidden" name="visitId" value={vis.id} /><input type="hidden" name="projectId" value={p.id} /><button className="btn-soft btn-sm">{payload ? "Re-run" : "Run"} photo & progress check</button></form>}
                      {canVerify && vis.status === "submitted" && vis.officerId !== v!.user.id && (
                        <form action={reviewVisitAction} className="flex flex-wrap gap-2"><input type="hidden" name="visitId" value={vis.id} /><input type="hidden" name="projectId" value={p.id} /><input name="note" placeholder="Review note" className="input py-1 text-sm w-44" /><button name="decision" value="verified" className="btn-primary btn-sm">Verify progress</button><button name="decision" value="rejected" className="btn-danger btn-sm">Reject</button></form>
                      )}
                      {canEdit && vis.status === "verified" && <form action={draftStoryAction}><input type="hidden" name="fromType" value="site_visit" /><input type="hidden" name="fromId" value={vis.id} /><input type="hidden" name="back" value={`/projects/${p.id}`} /><button className="btn-soft btn-sm">Draft a story from this visit</button></form>}
                      {photos.some((ph) => !ph.approved) && vis.status === "verified" && <span className="text-xs muted">Some photos are still waiting for approval.</span>}
                      {vis.status === "verified" && photos.length > 0 && <span className="chip2 tone-green text-[11.5px]">Photos approved for public pages</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
          <Card icon={Milestone} tone="amber" title="Milestones" id="milestones">
            <table className="tbl"><thead><tr><th>Milestone</th><th className="r">Weight</th><th>Due</th><th className="w-40">Progress</th>{canEdit && <th></th>}</tr></thead>
              <tbody>{ms.map((m) => <tr key={m.id}><td>{m.title}<SourceNote fileId={m.sourceFileId} sourceRef={m.sourceRef} /></td><td className="r">{m.weight}</td><td>{fmtDate(m.dueDate)}</td><td><Progress value={m.progress} /></td>
                {canEdit && <td><form action={updateMilestone} className="flex gap-1"><input type="hidden" name="id" value={m.id} /><input name="progress" type="number" min={0} max={100} defaultValue={m.progress} className="input w-20 py-1 text-sm" /><input type="hidden" name="recompute" value="1" /><button className="btn-soft btn-sm">Save</button></form></td>}</tr>)}</tbody></table>
          </Card>
          <Card icon={Receipt} tone="accent" title="Payments and certificates" id="payments">
            <table className="tbl"><thead><tr><th>Certificate</th><th>Date</th><th>Status</th><th className="r">Amount</th></tr></thead>
              <tbody>{pays.map((x) => <tr key={x.id}><td>{x.certificateNo}<SourceNote fileId={x.sourceFileId} sourceRef={x.sourceRef} /></td><td>{fmtDate(x.date)}</td><td><StatusChip tone={x.status === "paid" ? "green" : "amber"}>{x.status}</StatusChip></td><td className="r">{money(x.amount)}</td></tr>)}</tbody>
              <tfoot><tr><td colSpan={3}>Paid (financial progress {pct(fin)})</td><td className="r">{money(paid)}</td></tr></tfoot></table>
            {canEdit && <form action={addPaymentAction} className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-5"><input type="hidden" name="projectId" value={p.id} /><input name="certificateNo" placeholder="Certificate no." required className="input py-1" /><input name="date" type="date" required className="input py-1" /><input name="amount" type="number" step="0.01" placeholder="Amount" required className="input py-1" /><select name="status" className="input py-1"><option value="certified">Certified</option><option value="paid">Paid</option></select><button className="btn-soft">Add payment</button></form>}
          </Card>
        </div>
        <div className="space-y-4">
          {p.lat != null && p.lng != null && <Card icon={MapPin} tone="green" title="Location"><MapView height={240} bubbles={[]} center={{ lat: p.lat, lng: p.lng, zoom: 13 }} points={[{ id: p.id, lat: p.lat, lng: p.lng, title: p.title, sub: p.status, color: RAG_COLORS[rag], href: `/projects/${p.id}` }]} /></Card>}
          <Card icon={ListChecks} tone="slate" title="Lifecycle"><LifecycleActions type="project" id={p.id} item={{ lifecycle: p.lifecycle, prevLifecycle: p.prevLifecycle, mdaId: p.mdaId, areaPath: sc.path }} /><p className="mt-2 text-xs muted">Only published projects appear on the open-data portal.</p><div className="mt-2"><SourceNote fileId={p.sourceFileId} sourceRef={p.sourceRef} /></div></Card>
          {canEdit && (
            <Card icon={PenLine} tone="violet" title="Edit contract">
              <form action={updateProject} className="space-y-2 text-sm"><input type="hidden" name="id" value={p.id} />
                <div><label className="label">Status</label><select name="status" defaultValue={p.status} className="input py-1">{["planned", "ongoing", "completed", "suspended", "abandoned"].map((x) => <option key={x}>{x}</option>)}</select></div>
                <div><label className="label">Contractor</label><select name="contractorId" defaultValue={p.contractorId ?? ""} className="input py-1"><option value="">(none)</option>{contractors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                <div><label className="label">Contract sum</label><input name="contractSum" type="number" defaultValue={p.contractSum} className="input py-1" /></div>
                <div className="grid grid-cols-2 gap-2"><div><label className="label">Start</label><input name="startDate" type="date" defaultValue={p.startDate ?? ""} className="input py-1" /></div><div><label className="label">End</label><input name="endDate" type="date" defaultValue={p.endDate ?? ""} className="input py-1" /></div></div>
                <button className="btn-primary btn-sm">Save</button>
              </form>
            </Card>
          )}
          <Card icon={MessageSquareText} tone="violet" title={`Citizen reports (${reports.length})`}>{reports.length ? <ul className="space-y-1 text-sm">{reports.map((r) => <li key={r.id}><Link href={`/feedback/${r.id}`}>{r.trackingCode}</Link> · {r.title} <StatusChip>{r.status}</StatusChip></li>)}</ul> : <p className="text-sm muted">None.</p>}</Card>
          <Card icon={History} tone="slate" title="Change history">{history.length ? <ul className="space-y-1 text-xs">{history.map((h) => <li key={h.a.id}>{fmtDateTime(h.a.at, s.profile.timezone)} · {h.who ?? "system"} · {h.a.action}</li>)}</ul> : <p className="text-xs muted">No changes recorded.</p>}<Link href={`/admin/audit?entity=${p.id}`} className="mt-2 block text-xs">Full audit trail →</Link></Card>
        </div>
      </div>
    </div>
  );
}
