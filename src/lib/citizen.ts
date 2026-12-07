/** Citizen feedback: public submission (no login), tracking, triage, assignment and status updates. */
import { randomBytes } from "crypto";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "./audit";
import { rateLimit } from "./ratelimit";
import { similarity, spamScore, haversineM } from "./text-sim";
import { loadSettings } from "./settings";
import { canOn, type Actor } from "./rbac";

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function trackingCode() {
  const b = randomBytes(8);
  const s = [...b].map((x) => ALPHA[x % ALPHA.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}`;
}

export const ReportInput = z.object({
  category: z.string().min(1).max(80),
  title: z.string().trim().min(4).max(140),
  description: z.string().trim().min(10).max(4000),
  projectId: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  areaId: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  reporterName: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().email().max(160).optional().or(z.literal("").transform(() => undefined)),
  wantsFollowUp: z.coerce.boolean().optional(),
  /** Honeypot: real people never fill this. */
  website: z.string().optional(),
  /** Seconds the form was open; bots post instantly. */
  elapsed: z.coerce.number().optional(),
});
export type ReportInputT = z.input<typeof ReportInput>;

export interface SubmitResult { ok: boolean; code?: string; id?: string; error?: string; duplicateOf?: string | null }

export async function submitReport(raw: ReportInputT, ipHash: string): Promise<SubmitResult> {
  const parsed = ReportInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  const r = parsed.data;
  const s = await loadSettings();
  if (!s.citizenCategories.includes(r.category)) return { ok: false, error: "Choose a category from the list." };
  if (!(await rateLimit(`report:${ipHash}`, s.rules.citizenRateLimitPerHour, 3600))) return { ok: false, error: "Too many reports from this connection. Please try again in an hour." };
  // Belt and braces when Redis is down: DB count over the last hour.
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.citizenReports).where(and(eq(schema.citizenReports.ipHash, ipHash), gte(schema.citizenReports.createdAt, new Date(Date.now() - 3600_000))));
  if (n >= s.rules.citizenRateLimitPerHour) return { ok: false, error: "Too many reports from this connection. Please try again in an hour." };

  const bot = !!r.website || (r.elapsed != null && r.elapsed < 3);
  const spam = bot || spamScore(`${r.title} ${r.description}`) >= 0.6;
  let projectMda: { mdaId: string | null; sectorId: string | null; areaId: string | null } | null = null;
  if (r.projectId) {
    const [p] = await db.select({ mdaId: schema.projects.mdaId, sectorId: schema.projects.sectorId, areaId: schema.projects.areaId }).from(schema.projects).where(eq(schema.projects.id, r.projectId));
    projectMda = p ?? null;
  }
  const duplicateOf = spam ? null : await findDuplicate({ ...r, areaId: r.areaId ?? projectMda?.areaId ?? undefined });
  const code = trackingCode();
  const [row] = await db.insert(schema.citizenReports).values({
    trackingCode: code, category: r.category, title: r.title, description: r.description,
    projectId: r.projectId ?? null, areaId: r.areaId ?? projectMda?.areaId ?? null, sectorId: projectMda?.sectorId ?? null,
    lat: r.lat ?? null, lng: r.lng ?? null, reporterName: r.reporterName || null, phone: r.phone || null, email: r.email || null,
    wantsFollowUp: !!r.wantsFollowUp && !!(r.phone || r.email), ipHash,
    moderation: spam ? "spam" : "pending", status: spam ? "rejected" : "new", duplicateOf,
  }).returning();
  await db.insert(schema.reportUpdates).values({ reportId: row.id, status: row.status, note: spam ? "Received." : "Report received. It will be reviewed by the M&E team.", isPublic: true });
  await audit({ action: "citizen_report.submit", entityType: "citizen_report", entityId: row.id, after: { category: row.category, spam, duplicateOf }, meta: { ipHash } });
  return { ok: true, code, id: row.id, duplicateOf };
}

/** Same project or within 300 m, recent, and similar text. */
export async function findDuplicate(r: { title: string; description: string; projectId?: string; areaId?: string; lat?: number; lng?: number }) {
  const recent = await db.select({ id: schema.citizenReports.id, title: schema.citizenReports.title, description: schema.citizenReports.description, projectId: schema.citizenReports.projectId, areaId: schema.citizenReports.areaId, lat: schema.citizenReports.lat, lng: schema.citizenReports.lng, duplicateOf: schema.citizenReports.duplicateOf })
    .from(schema.citizenReports).where(and(gte(schema.citizenReports.createdAt, new Date(Date.now() - 30 * 86400_000)), sql`${schema.citizenReports.moderation} <> 'spam'`)).orderBy(desc(schema.citizenReports.createdAt)).limit(300);
  let best: { id: string; score: number } | null = null;
  for (const x of recent) {
    const near = (r.projectId && x.projectId === r.projectId) || (r.lat != null && r.lng != null && x.lat != null && x.lng != null && haversineM({ lat: r.lat, lng: r.lng }, { lat: x.lat, lng: x.lng }) < 300) || (r.areaId && x.areaId === r.areaId);
    if (!near) continue;
    const score = similarity(`${r.title} ${r.description}`, `${x.title} ${x.description}`);
    if (score >= 0.35 && (!best || score > best.score)) best = { id: x.duplicateOf ?? x.id, score };
  }
  return best?.id ?? null;
}

/** Public view: no personal details, only public updates, and nothing for spam. */
export async function trackReport(code: string) {
  const [r] = await db.select().from(schema.citizenReports).where(eq(schema.citizenReports.trackingCode, code.trim().toUpperCase()));
  if (!r) return null;
  const updates = await db.select({ status: schema.reportUpdates.status, note: schema.reportUpdates.note, createdAt: schema.reportUpdates.createdAt })
    .from(schema.reportUpdates).where(and(eq(schema.reportUpdates.reportId, r.id), eq(schema.reportUpdates.isPublic, true))).orderBy(schema.reportUpdates.createdAt);
  let mdaName: string | null = null;
  if (r.mdaId) { const [m] = await db.select({ name: schema.mdas.name }).from(schema.mdas).where(eq(schema.mdas.id, r.mdaId)); mdaName = m?.name ?? null; }
  return { code: r.trackingCode, title: r.title, category: r.category, status: r.status, createdAt: r.createdAt, mdaName, updates, description: r.moderation === "approved" ? r.description : null };
}

export const REPORT_STATUSES = ["new", "triaged", "assigned", "in_progress", "resolved", "closed", "rejected"] as const;

async function reportScope(id: string) {
  const [r] = await db.select({ r: schema.citizenReports, path: schema.areas.path }).from(schema.citizenReports).leftJoin(schema.areas, eq(schema.areas.id, schema.citizenReports.areaId)).where(eq(schema.citizenReports.id, id));
  return r ?? null;
}

/** M&E triage: category, MDA, urgency, moderation. Moves "new" to "triaged" (or "assigned" with an MDA). */
export async function triageReport(actor: Actor, id: string, t: { category?: string; mdaId?: string | null; sectorId?: string | null; urgency?: string; moderation?: "approved" | "hidden" | "spam" | "pending"; duplicateOf?: string | null }) {
  const row = await reportScope(id);
  if (!row) throw new Error("Not found");
  if (!canOn(actor, "feedback.triage", { mdaId: row.r.mdaId, areaPath: row.path })) throw new Error("Not allowed");
  const set: Partial<typeof schema.citizenReports.$inferInsert> = { updatedAt: new Date() };
  if (t.category) set.category = t.category;
  if (t.urgency) set.urgency = t.urgency;
  if (t.moderation) set.moderation = t.moderation;
  if (t.sectorId !== undefined) set.sectorId = t.sectorId;
  if (t.duplicateOf !== undefined) set.duplicateOf = t.duplicateOf;
  if (t.mdaId !== undefined) { set.mdaId = t.mdaId; if (t.mdaId) { set.assignedAt = new Date(); } }
  if (row.r.status === "new") set.status = t.mdaId ? "assigned" : "triaged";
  else if (t.mdaId && row.r.status === "triaged") set.status = "assigned";
  if (t.moderation === "spam") set.status = "rejected";
  await db.update(schema.citizenReports).set(set).where(eq(schema.citizenReports.id, id));
  if (t.moderation) {
    await db.update(schema.media).set({ approved: t.moderation === "approved" }).where(and(eq(schema.media.ownerType, "citizen_report"), eq(schema.media.ownerId, id)));
    const { enqueue } = await import("./queue"); await enqueue("search.index", { type: "citizen_report", id });
  }
  if (set.status && set.status !== row.r.status) {
    let note = set.status === "assigned" ? "Your report has been passed to the responsible MDA." : set.status === "triaged" ? "Your report has been reviewed." : "Your report was closed.";
    if (set.status === "assigned" && t.mdaId) { const [m] = await db.select({ name: schema.mdas.name }).from(schema.mdas).where(eq(schema.mdas.id, t.mdaId)); if (m) note = `Your report has been passed to ${m.name}.`; }
    await db.insert(schema.reportUpdates).values({ reportId: id, status: set.status, note, isPublic: true, actorId: actor.id });
  }
  await audit({ actorId: actor.id, action: "citizen_report.triage", entityType: "citizen_report", entityId: id, before: { status: row.r.status, mdaId: row.r.mdaId, moderation: row.r.moderation }, after: set });
}

/** Status update by M&E or the assigned MDA / area officer. */
export async function updateReportStatus(actor: Actor, id: string, status: (typeof REPORT_STATUSES)[number], note: string, isPublic = true) {
  const row = await reportScope(id);
  if (!row) throw new Error("Not found");
  if (!canOn(actor, "feedback.respond", { mdaId: row.r.mdaId, areaPath: row.path })) throw new Error("Not allowed");
  if (!REPORT_STATUSES.includes(status)) throw new Error("Bad status");
  await db.update(schema.citizenReports).set({ status, updatedAt: new Date(), resolvedAt: status === "resolved" ? new Date() : row.r.resolvedAt }).where(eq(schema.citizenReports.id, id));
  await db.insert(schema.reportUpdates).values({ reportId: id, status, note: note.trim() || `Status changed to ${status.replace("_", " ")}.`, isPublic, actorId: actor.id });
  await audit({ actorId: actor.id, action: "citizen_report.status", entityType: "citizen_report", entityId: id, before: { status: row.r.status }, after: { status, isPublic } });
  if (row.r.wantsFollowUp && isPublic && (row.r.email || row.r.phone)) {
    const { enqueue } = await import("./queue");
    await enqueue("email.send", { to: row.r.email, phone: row.r.phone, subject: `Update on report ${row.r.trackingCode}`, text: `${note}\n\nTrack it any time with code ${row.r.trackingCode}.` });
  }
}
