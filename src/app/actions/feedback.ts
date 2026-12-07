"use server";
import { redirect } from "next/navigation";
import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { submitReport, triageReport, updateReportStatus, REPORT_STATUSES } from "@/lib/citizen";
import { clientIp, hashIp, mustCan, requireViewer } from "@/lib/auth";
import { loadSettings } from "@/lib/settings";
import { putObject } from "@/lib/storage";
import { enqueue } from "@/lib/queue";
import { suggestTriage, type TriagePayload } from "@/lib/ai/features";
import { audit } from "@/lib/audit";

export interface PublicReportState { ok?: boolean; code?: string; error?: string }
const IMG = ["image/jpeg", "image/png", "image/webp", "image/heic"];

/** Public, no login. Photos are optional; triage suggestions are prepared in the background. */
export async function submitPublicReport(_: PublicReportState, fd: FormData): Promise<PublicReportState> {
  const s = await loadSettings();
  const g = (k: string) => { const x = fd.get(k); return x == null ? undefined : String(x); };
  const photos = (fd.getAll("photos") as File[]).filter((f) => f && f.size);
  if (photos.length > 3) return { error: "Attach at most 3 photos." };
  for (const f of photos) {
    if (!IMG.includes(f.type)) return { error: "Photos must be JPEG, PNG or WebP images." };
    if (f.size > s.rules.uploadMaxMb * 1024 * 1024) return { error: `Each photo must be under ${s.rules.uploadMaxMb} MB.` };
  }
  const r = await submitReport({
    category: g("category") ?? "", title: g("title") ?? "", description: g("description") ?? "", projectId: g("projectId"), areaId: g("areaId"),
    lat: g("lat") ? Number(g("lat")) : undefined, lng: g("lng") ? Number(g("lng")) : undefined, reporterName: g("reporterName"), phone: g("phone"), email: g("email"),
    wantsFollowUp: fd.get("wantsFollowUp") === "on", website: g("website"), elapsed: g("elapsed") ? Number(g("elapsed")) : undefined,
  }, hashIp(await clientIp()));
  if (!r.ok || !r.id) return { error: r.error ?? "Could not save the report." };
  for (const f of photos) {
    const key = `reports/${r.id}/${randomUUID()}.${f.type.split("/")[1] ?? "jpg"}`;
    await putObject(key, Buffer.from(await f.arrayBuffer()), f.type);
    const [m] = await db.insert(schema.media).values({ ownerType: "citizen_report", ownerId: r.id, key, contentType: f.type, filename: f.name.slice(-80), size: f.size }).returning();
    await enqueue("media.process", { mediaId: m.id });
  }
  await enqueue("report.triage", { reportId: r.id });
  return { ok: true, code: r.code };
}

export async function triageAction(fd: FormData) {
  const v = await mustCan("feedback.triage");
  const id = String(fd.get("id"));
  const opt = (k: string) => (fd.has(k) ? String(fd.get(k)) || null : undefined);
  await triageReport(v.actor, id, { category: String(fd.get("category") ?? "") || undefined, mdaId: opt("mdaId"), sectorId: opt("sectorId"), urgency: String(fd.get("urgency") ?? "") || undefined, moderation: (String(fd.get("moderation") ?? "") || undefined) as "approved" | undefined, duplicateOf: opt("duplicateOf") });
  redirect(`/feedback/${id}`);
}

/** A human accepts the AI/rules triage suggestion; it is applied through the normal triage path. */
export async function acceptSuggestion(fd: FormData) {
  const v = await mustCan("feedback.triage");
  const [sg] = await db.select().from(schema.aiSuggestions).where(eq(schema.aiSuggestions.id, String(fd.get("suggestionId"))));
  if (!sg) throw new Error("Not found");
  const p = sg.payload as TriagePayload;
  if (fd.get("decision") === "accept") {
    await triageReport(v.actor, sg.entityId, { category: p.category ?? undefined, mdaId: p.mdaId, sectorId: p.sectorId, urgency: p.urgency, moderation: p.spam || p.abuse ? "hidden" : "approved", duplicateOf: p.duplicateOf });
    if (p.english) await db.update(schema.citizenReports).set({ descriptionEn: p.english, language: p.language }).where(eq(schema.citizenReports.id, sg.entityId));
  }
  const status = fd.get("decision") === "accept" ? "accepted" : "rejected";
  await db.update(schema.aiSuggestions).set({ status, decidedBy: v.user.id, decidedAt: new Date() }).where(eq(schema.aiSuggestions.id, sg.id));
  await audit({ actorId: v.user.id, action: `ai_suggestion.${status}`, entityType: "citizen_report", entityId: sg.entityId, meta: { suggestionId: sg.id, source: sg.source } });
  redirect(`/feedback/${sg.entityId}`);
}

export async function retriage(fd: FormData) {
  const v = await mustCan("feedback.triage");
  await suggestTriage(String(fd.get("id")), v.user.id);
  redirect(`/feedback/${String(fd.get("id"))}`);
}

export async function statusAction(fd: FormData) {
  const v = await requireViewer();
  const id = String(fd.get("id"));
  await updateReportStatus(v.actor, id, String(fd.get("status")) as (typeof REPORT_STATUSES)[number], String(fd.get("note") ?? ""), fd.get("isPublic") === "on");
  redirect(`/feedback/${id}`);
}
