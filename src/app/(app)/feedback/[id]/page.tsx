import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { can, canOn } from "@/lib/rbac";
import { REPORT_STATUSES } from "@/lib/citizen";
import { fmtDateTime } from "@/lib/format";
import { requireViewer } from "@/lib/auth";
import type { TriagePayload } from "@/lib/ai/features";
import { Card, PageHeader, StatusChip, Notice, Timeline } from "@/components/ui";
import MapView from "@/components/MapView";
import { acceptSuggestion, retriage, statusAction, triageAction } from "@/app/actions/feedback";
import { ClipboardCheck, History, MapPin, MessageSquareText, ScrollText, Sparkles } from "lucide-react";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer();
  const { s, lk } = await pageCtx();
  const [row] = await db.select({ r: schema.citizenReports, path: schema.areas.path }).from(schema.citizenReports).leftJoin(schema.areas, eq(schema.areas.id, schema.citizenReports.areaId)).where(eq(schema.citizenReports.id, id));
  if (!row) notFound();
  const { r } = row;
  if (!canOn(v.actor, "data.read", { mdaId: r.mdaId, areaPath: row.path }) && !can(v.actor, "feedback.triage")) notFound();
  const [updates, photos, sugg, proj, dup] = await Promise.all([
    db.select().from(schema.reportUpdates).where(eq(schema.reportUpdates.reportId, id)).orderBy(schema.reportUpdates.createdAt),
    db.select().from(schema.media).where(and(eq(schema.media.ownerType, "citizen_report"), eq(schema.media.ownerId, id))),
    db.select().from(schema.aiSuggestions).where(and(eq(schema.aiSuggestions.entityType, "citizen_report"), eq(schema.aiSuggestions.entityId, id))).orderBy(desc(schema.aiSuggestions.createdAt)).limit(1),
    r.projectId ? db.select().from(schema.projects).where(eq(schema.projects.id, r.projectId)) : Promise.resolve([]),
    r.duplicateOf ? db.select().from(schema.citizenReports).where(eq(schema.citizenReports.id, r.duplicateOf)) : Promise.resolve([]),
  ]);
  const sg = sugg[0];
  const p = sg?.payload as TriagePayload | undefined;
  const triage = canOn(v.actor, "feedback.triage", { mdaId: r.mdaId, areaPath: row.path });
  const respond = canOn(v.actor, "feedback.respond", { mdaId: r.mdaId, areaPath: row.path });
  const areaName = r.areaId ? lk.byId.get(r.areaId)?.name : null;
  return (
    <div>
      <PageHeader icon={MessageSquareText} tone="violet" crumbs={<nav className="mb-2 text-sm"><Link href="/feedback">Citizen feedback</Link></nav>} title={r.title}
        subtitle={<><span className="font-mono">{r.trackingCode}</span> · {r.category} · {areaName ?? "no location"} · received {fmtDateTime(r.createdAt, s.profile.timezone)} · <StatusChip tone="blue">{r.status.replace("_", " ")}</StatusChip> · moderation: {r.moderation} {r.urgency === "high" && <StatusChip tone="red">urgent</StatusChip>}</>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card icon={MessageSquareText} tone="violet" title="Report">
            <p className="whitespace-pre-wrap text-sm">{r.description}</p>
            {r.descriptionEn && <div className="mt-2 rounded bg-slate-50 p-2 text-sm"><b>English ({r.language}):</b> {r.descriptionEn}</div>}
            {proj[0] && <p className="mt-2 text-sm">About project: <Link href={`/projects/${proj[0].id}`}>{proj[0].code} · {proj[0].title}</Link></p>}
            {dup[0] && <p className="mt-2 text-sm">Possible duplicate of <Link href={`/feedback/${dup[0].id}`}>{dup[0].trackingCode} · {dup[0].title}</Link></p>}
            {photos.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{photos.map((m) => <a key={m.id} href={`/api/media/${m.key}`}><img src={`/api/media/${m.thumbKey ?? m.key}`} alt="" className="h-28 rounded object-cover" /></a>)}</div>}
            <div className="mt-3 text-sm muted">Reporter: {r.reporterName || "anonymous"}{triage && (r.phone || r.email) ? ` · ${[r.phone, r.email].filter(Boolean).join(" · ")}` : ""} · follow-up {r.wantsFollowUp ? "requested" : "not requested"}</div>
          </Card>
          {r.lat != null && r.lng != null && <Card icon={MapPin} tone="green" title="Location"><MapView height={240} bubbles={[]} center={{ lat: r.lat, lng: r.lng, zoom: 14 }} points={[{ id: r.id, lat: r.lat, lng: r.lng, title: r.title, sub: r.category, color: "#ef4444", href: `/feedback/${r.id}` }]} /></Card>}
          <Card icon={History} tone="slate" title="Updates">
            <Timeline items={updates.map((u) => ({ key: u.id, tone: u.isPublic ? "brand" : "slate", when: `${fmtDateTime(u.createdAt, s.profile.timezone)} · ${u.status ?? ""} · ${u.isPublic ? "public" : "internal"}`, body: u.note }))} />
            {respond && (
              <form action={statusAction} className="mt-3 grid gap-2 text-sm sm:grid-cols-[1fr_3fr]">
                <input type="hidden" name="id" value={r.id} />
                <select name="status" defaultValue={r.status} className="input py-1">{REPORT_STATUSES.map((st) => <option key={st} value={st}>{st.replace("_", " ")}</option>)}</select>
                <input name="note" placeholder="Note to the citizen (or internal)" className="input py-1" />
                <label className="flex items-center gap-1"><input type="checkbox" name="isPublic" defaultChecked /> Visible to the citizen</label>
                <button className="btn-primary btn-sm justify-self-start">Post update</button>
              </form>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card icon={Sparkles} tone="violet" title="Triage suggestion" actions={triage && <form action={retriage}><input type="hidden" name="id" value={r.id} /><button className="btn-soft btn-sm">Re-run</button></form>}>
            {!p ? <p className="text-sm muted">No suggestion yet.</p> : (
              <div className="space-y-1 text-sm">
                <div className="text-xs muted">Prepared by {sg.source === "ai" ? "AI model + rules" : "rules (no AI key set)"} · {sg.status}</div>
                <div>Category: <b>{p.category ?? "–"}</b></div>
                <div>Sector: <b>{p.sectorId ? lk.byId.get(p.sectorId)?.name : "–"}</b></div>
                <div>MDA: <b>{p.mdaId ? lk.byId.get(p.mdaId)?.name : "–"}</b></div>
                <div>Urgency: <b>{p.urgency}</b> · Language: {p.language}</div>
                {p.duplicateOf && <div>Possible duplicate: <Link href={`/feedback/${p.duplicateOf}`}>view</Link></div>}
                {(p.spam || p.abuse) && <Notice tone="warn">Flagged as {p.spam ? "spam" : ""}{p.abuse ? " abusive" : ""}</Notice>}
                {p.english && <div className="rounded bg-slate-50 p-2">Translation: {p.english}</div>}
                {p.reasons.length > 0 && <ul className="list-disc pl-4 text-xs muted">{p.reasons.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                {triage && sg.status === "pending" && <form action={acceptSuggestion} className="flex gap-2 pt-1"><input type="hidden" name="suggestionId" value={sg.id} /><button name="decision" value="accept" className="btn-primary btn-sm">Accept</button><button name="decision" value="reject" className="btn-soft btn-sm">Dismiss</button></form>}
              </div>
            )}
          </Card>
          {triage && (
            <Card icon={ClipboardCheck} title="Triage and moderation">
              <form action={triageAction} className="space-y-2 text-sm">
                <input type="hidden" name="id" value={r.id} />
                <div><label className="label">Category</label><select name="category" defaultValue={r.category} className="input py-1">{s.citizenCategories.map((c) => <option key={c}>{c}</option>)}</select></div>
                <div><label className="label">Assign to MDA</label><select name="mdaId" defaultValue={r.mdaId ?? ""} className="input py-1"><option value="">Unassigned</option>{lk.mdas.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
                <div><label className="label">Sector</label><select name="sectorId" defaultValue={r.sectorId ?? ""} className="input py-1"><option value="">–</option>{lk.sectors.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
                <div><label className="label">Urgency</label><select name="urgency" defaultValue={r.urgency} className="input py-1"><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></div>
                <div><label className="label">Moderation (public visibility)</label><select name="moderation" defaultValue={r.moderation} className="input py-1"><option value="pending">Pending</option><option value="approved">Approved: show on open data</option><option value="hidden">Hidden</option><option value="spam">Spam</option></select></div>
                <button className="btn-primary btn-sm">Save triage</button>
              </form>
            </Card>
          )}
          <Card icon={ScrollText} tone="slate" title="History"><Link href={`/admin/audit?entity=citizen_report&id=${r.id}`} className="text-sm">Audit trail</Link></Card>
        </div>
      </div>
    </div>
  );
}
