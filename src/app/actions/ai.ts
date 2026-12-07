"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { mustCan } from "@/lib/auth";
import { ask, type QaAnswer } from "@/lib/qa";
import { draftNarrative, type NarrativeKind } from "@/lib/narratives";
import { scanAnomalies } from "@/lib/anomalies";
import { audit } from "@/lib/audit";

export async function askAction(_: QaAnswer | { error: string } | null, fd: FormData): Promise<QaAnswer | { error: string } | null> {
  const v = await mustCan("data.read");
  const q = String(fd.get("q") ?? "").trim();
  if (q.length < 4) return { error: "Type a question." };
  return ask(q.slice(0, 400), v.actor);
}

export async function draftNarrativeAction(fd: FormData) {
  const v = await mustCan("content.edit");
  const n = await draftNarrative(String(fd.get("kind")) as NarrativeKind, String(fd.get("period")), fd.get("mda") ? { mda: String(fd.get("mda")) } : {}, v.user.id);
  redirect(`/reports/${n.id}`);
}

export async function saveNarrativeAction(fd: FormData) {
  const v = await mustCan("content.edit");
  const id = String(fd.get("id"));
  const [n] = await db.select().from(schema.narratives).where(eq(schema.narratives.id, id));
  if (!n) throw new Error("Not found");
  if (n.lifecycle === "published" || n.lifecycle === "trashed") redirect(`/reports/${id}?err=${encodeURIComponent("Unpublish before editing")}`);
  const body = String(fd.get("body") ?? "");
  await db.update(schema.narratives).set({ body, updatedAt: new Date() }).where(eq(schema.narratives.id, id));
  await audit({ actorId: v.user.id, action: "narrative.edit", entityType: "narrative", entityId: id, before: { body: n.body }, after: { body } });
  redirect(`/reports/${id}`);
}

export async function anomalyDecision(fd: FormData) {
  const v = await mustCan("visit.verify");
  const id = String(fd.get("id")), status = String(fd.get("status"));
  if (!["open", "confirmed", "dismissed"].includes(status)) throw new Error("Bad status");
  await db.update(schema.anomalies).set({ status, decidedBy: v.user.id, updatedAt: new Date() }).where(eq(schema.anomalies.id, id));
  await audit({ actorId: v.user.id, action: `anomaly.${status}`, entityType: "anomaly", entityId: id });
  redirect(String(fd.get("back") ?? "/anomalies"));
}

export async function rescanAnomalies() {
  const v = await mustCan("visit.verify");
  const n = await scanAnomalies();
  await audit({ actorId: v.user.id, action: "anomaly.scan", meta: { flags: n } });
  redirect("/anomalies");
}

export async function saveContentAction(fd: FormData) {
  const v = await mustCan("content.edit");
  const id = String(fd.get("id") ?? "");
  const vals = { title: String(fd.get("title")), body: String(fd.get("body") ?? ""), kind: String(fd.get("kind") ?? "news"), mdaId: String(fd.get("mdaId") ?? "") || null, updatedAt: new Date() };
  if (v.actor.role === "mda_officer") vals.mdaId = v.actor.mdaId ?? null;
  if (id) {
    const [c] = await db.select().from(schema.contentItems).where(eq(schema.contentItems.id, id));
    if (!c) throw new Error("Not found");
    if (v.actor.role === "mda_officer" && c.mdaId !== v.actor.mdaId) throw new Error("Not allowed");
    if (c.lifecycle === "published") redirect(`/content/${id}?err=${encodeURIComponent("Unpublish before editing")}`);
    await db.update(schema.contentItems).set(vals).where(eq(schema.contentItems.id, id));
    await audit({ actorId: v.user.id, action: "content.edit", entityType: "content_item", entityId: id, before: { title: c.title, body: c.body }, after: vals });
    redirect(`/content/${id}`);
  }
  const [c] = await db.insert(schema.contentItems).values({ ...vals, authorId: v.user.id }).returning();
  await audit({ actorId: v.user.id, action: "content.create", entityType: "content_item", entityId: c.id, after: vals });
  redirect(`/content/${c.id}`);
}
