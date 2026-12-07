/** Indicator values: entry and the verification step (approval = lifecycle publish, see lifecycle-server). */
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { audit } from "./audit";
import { canOn, canReview, type Actor } from "./rbac";

export async function addActual(actor: Actor, a: { indicatorId: string; period: string; value: number; dimension?: Record<string, string>; areaId?: string | null; notes?: string; submit?: boolean }) {
  const [ind] = await db.select().from(schema.indicators).where(eq(schema.indicators.id, a.indicatorId));
  if (!ind) throw new Error("Indicator not found");
  let areaPath: string | null = null;
  if (a.areaId) { const [x] = await db.select({ path: schema.areas.path }).from(schema.areas).where(eq(schema.areas.id, a.areaId)); areaPath = x?.path ?? null; }
  if (!canOn(actor, "actual.submit", { mdaId: actor.role === "lga_officer" ? undefined : ind.mdaId, areaPath: areaPath ?? actor.areaPath })) throw new Error("Not allowed for this indicator");
  const [row] = await db.insert(schema.indicatorActuals).values({
    indicatorId: a.indicatorId, period: a.period.trim(), value: a.value, dimension: a.dimension ?? {}, areaId: a.areaId ?? null, notes: a.notes ?? null,
    lifecycle: a.submit ? "in_review" : "draft", submittedBy: a.submit ? actor.id : null, submittedAt: a.submit ? new Date() : null,
  }).returning();
  await audit({ actorId: actor.id, action: a.submit ? "indicator_actual.submit" : "indicator_actual.create", entityType: "indicator_actual", entityId: row.id, after: { period: row.period, value: row.value, dimension: row.dimension } });
  return row;
}

export async function verifyActual(actor: Actor, id: string, note?: string) {
  const [a] = await db.select({ a: schema.indicatorActuals, mdaId: schema.indicators.mdaId }).from(schema.indicatorActuals).innerJoin(schema.indicators, eq(schema.indicators.id, schema.indicatorActuals.indicatorId)).where(eq(schema.indicatorActuals.id, id));
  if (!a) throw new Error("Not found");
  if (a.a.lifecycle !== "in_review") throw new Error("Only values in review can be verified.");
  if (!canReview(actor, "verify", { submittedBy: a.a.submittedBy, mdaId: a.mdaId })) throw new Error("Four-eyes rule: someone other than the submitter must verify.");
  await db.update(schema.indicatorActuals).set({ verifiedBy: actor.id, verifiedAt: new Date(), reviewNote: note ?? null }).where(eq(schema.indicatorActuals.id, id));
  await audit({ actorId: actor.id, action: "indicator_actual.verify", entityType: "indicator_actual", entityId: id, meta: note ? { note } : undefined });
}
