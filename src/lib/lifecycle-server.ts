/** Applies lifecycle moves to any content table, with scope checks and an audit entry. */
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { planTransition, type Lifecycle, type LifecycleAction, type TransitionResult } from "./lifecycle";
import { canReview, type Actor } from "./rbac";
import { audit } from "./audit";

export const CONTENT_TYPES = {
  project: schema.projects,
  budget_line: schema.budgetLines,
  indicator_actual: schema.indicatorActuals,
  content_item: schema.contentItems,
  evaluation: schema.evaluations,
  narrative: schema.narratives,
  story: schema.stories,
  me_report: schema.meReports,
} as const;
export type ContentType = keyof typeof CONTENT_TYPES;
export const isContentType = (t: string): t is ContentType => t in CONTENT_TYPES;

type AnyRow = { id: string; lifecycle: Lifecycle; prevLifecycle: Lifecycle | null; mdaId?: string | null; areaId?: string | null; [k: string]: unknown };

/** Load a row plus the MDA / area path used for scoping. */
export async function loadScoped(type: ContentType, id: string): Promise<(AnyRow & { areaPath: string | null }) | null> {
  const t = CONTENT_TYPES[type];
  const [row] = (await db.select().from(t).where(eq(t.id, id))) as unknown as AnyRow[];
  if (!row) return null;
  let mdaId = (row.mdaId as string | null) ?? null;
  let areaId = (row.areaId as string | null) ?? null;
  if (type === "indicator_actual") {
    const [ind] = await db.select({ mdaId: schema.indicators.mdaId }).from(schema.indicators).where(eq(schema.indicators.id, row.indicatorId as string));
    mdaId = ind?.mdaId ?? null;
  }
  if (type === "narrative") { mdaId = ((row.scope as Record<string, string>) ?? {}).mda ?? null; areaId = null; }
  let areaPath: string | null = null;
  if (areaId) { const [a] = await db.select({ path: schema.areas.path }).from(schema.areas).where(eq(schema.areas.id, areaId)); areaPath = a?.path ?? null; }
  // For scoping, an MDA officer's scope is by MDA only; area-scoped users match located rows.
  return { ...row, mdaId, areaPath };
}

export async function transition(actor: Actor, type: ContentType, id: string, action: LifecycleAction, note?: string): Promise<TransitionResult> {
  const row = await loadScoped(type, id);
  if (!row) return { ok: false, error: "Not found." };
  const plan = planTransition(actor, { lifecycle: row.lifecycle, prevLifecycle: row.prevLifecycle, mdaId: row.mdaId, areaPath: row.areaPath }, action);
  if (!plan.ok) return plan;
  const t = CONTENT_TYPES[type];
  if (type === "indicator_actual" && action === "publish") {
    if (!row.verifiedAt) return { ok: false, error: "Verify the value before approving it." };
    if (!canReview(actor, "approve", { submittedBy: row.submittedBy as string, verifiedBy: row.verifiedBy as string, mdaId: row.mdaId, areaPath: row.areaPath })) return { ok: false, error: "Four-eyes rule: someone other than the submitter must approve." };
  }
  if (plan.deleted) {
    await db.delete(t).where(eq(t.id, id));
    await reindexLater(type, id);
    await audit({ actorId: actor.id, action: `${type}.purge`, entityType: type, entityId: id, before: { lifecycle: row.lifecycle }, meta: { note } });
    return plan;
  }
  const set: Record<string, unknown> = { lifecycle: plan.to };
  if (action === "trash") set.prevLifecycle = row.lifecycle;
  if (action === "restore") set.prevLifecycle = null;
  if (type === "indicator_actual") {
    if (action === "submit") { set.submittedBy = actor.id; set.submittedAt = new Date(); set.verifiedBy = null; set.verifiedAt = null; }
    if (action === "publish") { set.approvedBy = actor.id; set.approvedAt = new Date(); }
    if (action === "return" && note) set.reviewNote = note;
  }
  if ((type === "content_item" || type === "me_report") && action === "publish") set.publishedAt = new Date();
  if (type === "narrative" && action === "publish") set.approvedBy = actor.id;
  if (type === "story" && action === "publish") { set.publishedAt = new Date(); set.approvedBy = actor.id; }
  await db.update(t).set(set as never).where(eq(t.id, id));
  await reindexLater(type, id);
  await audit({ actorId: actor.id, action: `${type}.${action}`, entityType: type, entityId: id, before: { lifecycle: row.lifecycle }, after: { lifecycle: plan.to }, meta: note ? { note } : undefined });
  return plan;
}

/** Keep the search index in step with publication state (runs in the worker, or inline in tests). */
async function reindexLater(type: ContentType, id: string) {
  try { const { enqueue } = await import("./queue"); await enqueue("search.index", { type, id }); } catch (e) { console.warn("[search] reindex enqueue failed", (e as Error).message); }
}
