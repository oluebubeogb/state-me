/** Projects: site visits (offline sync), photo storage, verification and progress roll-up. */
import { randomUUID } from "crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { audit } from "./audit";
import { canOn, type Actor } from "./rbac";
import { putObject } from "./storage";
import { milestoneProgress } from "./budget-math";

export async function projectScope(id: string) {
  const [r] = await db.select({ p: schema.projects, path: schema.areas.path }).from(schema.projects).leftJoin(schema.areas, eq(schema.areas.id, schema.projects.areaId)).where(eq(schema.projects.id, id));
  return r ?? null;
}

export interface VisitInput {
  clientId: string; projectId: string; visitedAt: string; lat?: number | null; lng?: number | null; accuracyM?: number | null;
  physicalProgress?: number | null; observations?: string; issues?: string; rating?: string;
  photos?: { name: string; type: string; data: Buffer; lat?: number | null; lng?: number | null; takenAt?: string | null }[];
}

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"];

/** Idempotent on clientId so an offline queue can retry safely. */
export async function saveVisit(actor: Actor, v: VisitInput) {
  const sc = await projectScope(v.projectId);
  if (!sc) throw new Error("Project not found");
  if (!canOn(actor, "visit.create", { mdaId: sc.p.mdaId, areaPath: sc.path })) throw new Error("Not allowed for this project");
  const [dup] = await db.select({ id: schema.siteVisits.id }).from(schema.siteVisits).where(eq(schema.siteVisits.clientId, v.clientId));
  if (dup) return { id: dup.id, duplicate: true };
  const progress = v.physicalProgress == null || Number.isNaN(v.physicalProgress) ? null : Math.max(0, Math.min(100, v.physicalProgress));
  const [row] = await db.insert(schema.siteVisits).values({
    projectId: v.projectId, officerId: actor.id, clientId: v.clientId, visitedAt: new Date(v.visitedAt || Date.now()),
    lat: v.lat ?? null, lng: v.lng ?? null, accuracyM: v.accuracyM ?? null, physicalProgress: progress,
    observations: v.observations?.slice(0, 5000) ?? null, issues: v.issues?.slice(0, 5000) ?? null, rating: v.rating ?? null,
  }).returning();
  for (const ph of v.photos ?? []) {
    if (!PHOTO_TYPES.includes(ph.type) || ph.data.length > 12 * 1024 * 1024) continue;
    const key = `visits/${row.id}/${randomUUID()}.${ph.type.split("/")[1]}`;
    await putObject(key, ph.data, ph.type);
    const [m] = await db.insert(schema.media).values({ ownerType: "site_visit", ownerId: row.id, key, contentType: ph.type, filename: ph.name.slice(0, 120), size: ph.data.length, lat: ph.lat ?? null, lng: ph.lng ?? null, takenAt: ph.takenAt ? new Date(ph.takenAt) : null, uploadedBy: actor.id }).returning();
    const { enqueue } = await import("./queue");
    await enqueue("media.process", { mediaId: m.id });
  }
  await audit({ actorId: actor.id, action: "site_visit.create", entityType: "site_visit", entityId: row.id, after: { projectId: v.projectId, progress, lat: v.lat, lng: v.lng } });
  const { enqueue } = await import("./queue");
  await enqueue("visit.check", { visitId: row.id }, { delay: 5000 });
  return { id: row.id, duplicate: false };
}

/** Verify (or reject) a visit. Verified progress becomes the project's physical progress. Four-eyes: not your own. */
export async function reviewVisit(actor: Actor, visitId: string, decision: "verified" | "rejected", note?: string) {
  const [v] = await db.select().from(schema.siteVisits).where(eq(schema.siteVisits.id, visitId));
  if (!v) throw new Error("Not found");
  const sc = await projectScope(v.projectId);
  if (!sc || !canOn(actor, "visit.verify", { mdaId: sc.p.mdaId, areaPath: sc.path })) throw new Error("Not allowed");
  if (v.officerId === actor.id && actor.role !== "super_admin") throw new Error("You cannot verify your own visit.");
  await db.update(schema.siteVisits).set({ status: decision, verifiedBy: actor.id, verifiedAt: new Date(), reviewNote: note ?? null }).where(eq(schema.siteVisits.id, visitId));
  // Photos of a verified visit become eligible for public pages (metadata-free copies only); rejected visits never are.
  await db.update(schema.media).set({ approved: decision === "verified" }).where(and(eq(schema.media.ownerType, "site_visit"), eq(schema.media.ownerId, visitId)));
  { const { enqueue } = await import("./queue"); await enqueue("search.index", { type: "project", id: v.projectId }); }
  if (decision === "verified" && v.physicalProgress != null) {
    await db.update(schema.projects).set({ physicalProgress: v.physicalProgress, lastProgressAt: v.visitedAt, status: v.physicalProgress >= 100 ? "completed" : sc.p.status === "planned" ? "ongoing" : sc.p.status, updatedAt: new Date() }).where(eq(schema.projects.id, v.projectId));
  }
  await audit({ actorId: actor.id, action: `site_visit.${decision}`, entityType: "site_visit", entityId: visitId, before: { status: v.status }, after: { status: decision, projectProgress: v.physicalProgress }, meta: note ? { note } : undefined });
}

/** Physical progress from weighted milestones (used when milestones change). */
export async function recomputeFromMilestones(projectId: string, actorId: string | null) {
  const ms = await db.select().from(schema.milestones).where(eq(schema.milestones.projectId, projectId));
  if (!ms.length) return null;
  const pct = Math.round(milestoneProgress(ms) * 10) / 10;
  await db.update(schema.projects).set({ physicalProgress: pct, lastProgressAt: new Date(), updatedAt: new Date() }).where(eq(schema.projects.id, projectId));
  await audit({ actorId, action: "project.progress_from_milestones", entityType: "project", entityId: projectId, after: { physicalProgress: pct } });
  return pct;
}

export async function addPayment(actor: Actor, projectId: string, p: { certificateNo: string; date: string; amount: number; status: string; milestoneId?: string | null }) {
  const sc = await projectScope(projectId);
  if (!sc || !canOn(actor, "project.edit", { mdaId: sc.p.mdaId, areaPath: sc.path })) throw new Error("Not allowed");
  const [row] = await db.insert(schema.payments).values({ projectId, certificateNo: p.certificateNo, date: p.date, amount: p.amount, status: p.status === "paid" ? "paid" : "certified", milestoneId: p.milestoneId ?? null }).returning();
  await audit({ actorId: actor.id, action: "payment.create", entityType: "payment", entityId: row.id, after: row });
  return row;
}

export async function visitsFor(projectId: string) {
  const vs = await db.select({ v: schema.siteVisits, officer: schema.users.displayName }).from(schema.siteVisits).leftJoin(schema.users, eq(schema.users.id, schema.siteVisits.officerId)).where(eq(schema.siteVisits.projectId, projectId));
  const photos = vs.length ? await db.select().from(schema.media).where(and(eq(schema.media.ownerType, "site_visit"), inArray(schema.media.ownerId, vs.map((x) => x.v.id)))) : [];
  return vs.sort((a, b) => b.v.visitedAt.getTime() - a.v.visitedAt.getTime()).map((x) => ({ ...x, photos: photos.filter((p) => p.ownerId === x.v.id) }));
}
