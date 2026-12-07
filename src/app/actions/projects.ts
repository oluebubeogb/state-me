"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { mustCan } from "@/lib/auth";
import { addPayment, recomputeFromMilestones, reviewVisit, projectScope } from "@/lib/projects";
import { canOn, inScope } from "@/lib/rbac";
import { audit, diff } from "@/lib/audit";
import { saveSuggestion } from "@/lib/ai/features";

const str = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); return v || null; };

export async function createProject(fd: FormData) {
  const v = await mustCan("project.edit");
  const mdaId = v.actor.role === "mda_officer" ? v.actor.mdaId! : String(fd.get("mdaId"));
  if (!inScope(v.actor, { mdaId })) throw new Error("Outside your MDA");
  const [m] = await db.select().from(schema.mdas).where(eq(schema.mdas.id, mdaId));
  const [p] = await db.insert(schema.projects).values({
    code: String(fd.get("code")).trim(), title: String(fd.get("title")).trim(), description: str(fd, "description"), mdaId, sectorId: m?.sectorId ?? null,
    areaId: str(fd, "areaId"), contractorId: str(fd, "contractorId"), contractSum: Number(fd.get("contractSum") || 0), startDate: str(fd, "startDate"), endDate: str(fd, "endDate"),
    lat: fd.get("lat") ? Number(fd.get("lat")) : null, lng: fd.get("lng") ? Number(fd.get("lng")) : null, fiscalYearId: str(fd, "fiscalYearId"), lifecycle: "draft",
  }).returning();
  await audit({ actorId: v.user.id, action: "project.create", entityType: "project", entityId: p.id, after: p });
  redirect(`/projects/${p.id}`);
}

export async function updateProject(fd: FormData) {
  const v = await mustCan("project.edit");
  const id = String(fd.get("id"));
  const sc = await projectScope(id);
  if (!sc || !canOn(v.actor, "project.edit", { mdaId: sc.p.mdaId, areaPath: sc.path })) throw new Error("Not allowed");
  const next = { status: String(fd.get("status")) as "ongoing", contractSum: Number(fd.get("contractSum") || 0), startDate: str(fd, "startDate"), endDate: str(fd, "endDate"), contractorId: str(fd, "contractorId") };
  const d = diff(sc.p as unknown as Record<string, unknown>, next);
  await db.update(schema.projects).set({ ...next, updatedAt: new Date() }).where(eq(schema.projects.id, id));
  await audit({ actorId: v.user.id, action: "project.update", entityType: "project", entityId: id, ...d });
  revalidatePath(`/projects/${id}`);
  redirect(`/projects/${id}`);
}

export async function updateMilestone(fd: FormData) {
  const v = await mustCan("project.edit");
  const id = String(fd.get("id"));
  const [m] = await db.select().from(schema.milestones).where(eq(schema.milestones.id, id));
  const sc = m ? await projectScope(m.projectId) : null;
  if (!m || !sc || !canOn(v.actor, "project.edit", { mdaId: sc.p.mdaId, areaPath: sc.path })) throw new Error("Not allowed");
  const progress = Math.max(0, Math.min(100, Number(fd.get("progress") || 0)));
  await db.update(schema.milestones).set({ progress, completedAt: progress >= 100 ? new Date().toISOString().slice(0, 10) : null }).where(eq(schema.milestones.id, id));
  await audit({ actorId: v.user.id, action: "milestone.update", entityType: "milestone", entityId: id, before: { progress: m.progress }, after: { progress } });
  if (fd.get("recompute")) await recomputeFromMilestones(m.projectId, v.user.id);
  redirect(`/projects/${m.projectId}#milestones`);
}

export async function addPaymentAction(fd: FormData) {
  const v = await mustCan("project.edit");
  const pid = String(fd.get("projectId"));
  await addPayment(v.actor, pid, { certificateNo: String(fd.get("certificateNo")), date: String(fd.get("date")), amount: Number(fd.get("amount")), status: String(fd.get("status")) });
  redirect(`/projects/${pid}#payments`);
}

export async function reviewVisitAction(fd: FormData) {
  const v = await mustCan("visit.verify");
  const decision = fd.get("decision") === "rejected" ? "rejected" : "verified";
  await reviewVisit(v.actor, String(fd.get("visitId")), decision, str(fd, "note") ?? undefined);
  redirect(`/projects/${String(fd.get("projectId"))}#visits`);
}

export async function runVisitCheck(fd: FormData) {
  const v = await mustCan("ai.use");
  const { checkVisit } = await import("@/lib/ai/features");
  await checkVisit(String(fd.get("visitId")), v.user.id);
  redirect(`/projects/${String(fd.get("projectId"))}#visits`);
}

export async function decideSuggestion(fd: FormData) {
  const v = await mustCan("ai.use");
  const id = String(fd.get("id"));
  const status = fd.get("decision") === "accepted" ? "accepted" : "rejected";
  await db.update(schema.aiSuggestions).set({ status, decidedBy: v.user.id, decidedAt: new Date() }).where(eq(schema.aiSuggestions.id, id));
  await audit({ actorId: v.user.id, action: `ai_suggestion.${status}`, entityType: "ai_suggestion", entityId: id });
  redirect(String(fd.get("back") ?? "/dashboard"));
}
void saveSuggestion;
