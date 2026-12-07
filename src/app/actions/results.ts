"use server";
import { redirect } from "next/navigation";
import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { mustCan, getViewer } from "@/lib/auth";
import { addActual, verifyActual } from "@/lib/results";
import { transition } from "@/lib/lifecycle-server";
import { putObject } from "@/lib/storage";
import { audit } from "@/lib/audit";

const EVIDENCE = ["application/pdf", "image/jpeg", "image/png", "image/webp", "text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];

export async function addActualAction(fd: FormData) {
  const v = await mustCan("actual.submit");
  const indicatorId = String(fd.get("indicatorId"));
  const dims: Record<string, string> = {};
  for (const [k, val] of fd.entries()) if (k.startsWith("dim_") && String(val)) dims[k.slice(4)] = String(val);
  const row = await addActual(v.actor, { indicatorId, period: String(fd.get("period")), value: Number(fd.get("value")), dimension: dims, areaId: String(fd.get("areaId") ?? "") || null, notes: String(fd.get("notes") ?? ""), submit: fd.get("submit") === "1" });
  for (const f of fd.getAll("evidence") as File[]) {
    if (!f.size) continue;
    if (f.size > 15 * 1024 * 1024 || !EVIDENCE.includes(f.type)) continue;
    const key = `evidence/${row.id}/${randomUUID()}-${f.name.replace(/[^\w.\-]+/g, "_").slice(-60)}`;
    await putObject(key, Buffer.from(await f.arrayBuffer()), f.type);
    await db.insert(schema.media).values({ ownerType: "indicator_actual", ownerId: row.id, key, contentType: f.type, filename: f.name, size: f.size, uploadedBy: v.user.id });
    await audit({ actorId: v.user.id, action: "evidence.upload", entityType: "indicator_actual", entityId: row.id, meta: { filename: f.name } });
  }
  redirect(`/results/indicators/${indicatorId}#values`);
}

export async function verifyActualAction(fd: FormData) {
  const v = await mustCan("actual.verify");
  await verifyActual(v.actor, String(fd.get("id")), String(fd.get("note") ?? "") || undefined);
  redirect(String(fd.get("back") ?? "/results/approvals"));
}

export async function approveActualAction(fd: FormData) {
  const v = await getViewer();
  if (!v) throw new Error("Sign in");
  const r = await transition(v.actor, "indicator_actual", String(fd.get("id")), "publish");
  const back = String(fd.get("back") ?? "/results/approvals");
  redirect(r.ok ? back : `${back}${back.includes("?") ? "&" : "?"}err=${encodeURIComponent(r.error ?? "")}`);
}

export async function saveRecommendation(fd: FormData) {
  const v = await mustCan("evaluation.edit");
  const id = String(fd.get("id") ?? "");
  const vals = { text: String(fd.get("text") ?? ""), responsibleMdaId: String(fd.get("mdaId") ?? "") || null, response: String(fd.get("response") ?? "") || null, action: String(fd.get("action") ?? "") || null, dueDate: String(fd.get("dueDate") ?? "") || null, status: String(fd.get("status") ?? "open") };
  if (id) {
    const [before] = await db.select().from(schema.recommendations).where(eq(schema.recommendations.id, id));
    await db.update(schema.recommendations).set(vals).where(eq(schema.recommendations.id, id));
    await audit({ actorId: v.user.id, action: "recommendation.update", entityType: "recommendation", entityId: id, before, after: vals });
  } else {
    const [r] = await db.insert(schema.recommendations).values({ ...vals, evaluationId: String(fd.get("evaluationId")) }).returning();
    await audit({ actorId: v.user.id, action: "recommendation.create", entityType: "recommendation", entityId: r.id, after: vals });
  }
  redirect(`/evaluations/${String(fd.get("evaluationId"))}`);
}

export async function saveEvaluation(fd: FormData) {
  const v = await mustCan("evaluation.edit");
  const id = String(fd.get("id") ?? "");
  const vals = { title: String(fd.get("title")), kind: String(fd.get("kind") ?? "process"), stage: String(fd.get("stage") ?? "planned"), mdaId: String(fd.get("mdaId") ?? "") || null, plannedStart: String(fd.get("plannedStart") ?? "") || null, plannedEnd: String(fd.get("plannedEnd") ?? "") || null, tor: String(fd.get("tor") ?? "") || null, findings: String(fd.get("findings") ?? "") || null };
  if (id) { await db.update(schema.evaluations).set(vals).where(eq(schema.evaluations.id, id)); await audit({ actorId: v.user.id, action: "evaluation.update", entityType: "evaluation", entityId: id, after: vals }); redirect(`/evaluations/${id}`); }
  const [e] = await db.insert(schema.evaluations).values(vals).returning();
  await audit({ actorId: v.user.id, action: "evaluation.create", entityType: "evaluation", entityId: e.id, after: vals });
  redirect(`/evaluations/${e.id}`);
}
