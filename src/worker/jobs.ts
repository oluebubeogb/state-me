/** Job handlers shared by the BullMQ worker and the in-process fallback. */
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getObject, putObject } from "@/lib/storage";
import { dHash, readExif, thumbnail, publicCopy } from "@/lib/images";

export async function runJob(name: string, data: Record<string, unknown>) {
  switch (name) {
    case "media.process": {
      const [m] = await db.select().from(schema.media).where(eq(schema.media.id, String(data.mediaId)));
      if (!m || !m.contentType.startsWith("image/")) return;
      const obj = await getObject(m.key);
      if (!obj) return;
      const [phash, thumb, pub, exif] = await Promise.all([dHash(obj.body).catch(() => null), thumbnail(obj.body).catch(() => null), publicCopy(obj.body).catch(() => null), readExif(obj.body)]);
      const stem = m.key.replace(/\.[a-z]+$/, "");
      let thumbKey: string | null = null, publicKey: string | null = null;
      if (thumb) { thumbKey = stem + "-thumb.webp"; await putObject(thumbKey, thumb, "image/webp"); }
      if (pub) { publicKey = stem + "-public.webp"; await putObject(publicKey, pub, "image/webp"); }
      await db.update(schema.media).set({ phash, thumbKey, publicKey, lat: m.lat ?? exif.lat ?? null, lng: m.lng ?? exif.lng ?? null, takenAt: m.takenAt ?? exif.takenAt ?? null }).where(eq(schema.media.id, m.id));
      return;
    }
    case "visit.check": { const { checkVisit } = await import("@/lib/ai/features"); await checkVisit(String(data.visitId)); return; }
    case "report.triage": { const { suggestTriage } = await import("@/lib/ai/features"); await suggestTriage(String(data.reportId)); return; }
    case "ingest.extract": { const { processSource } = await import("@/lib/ingest/pipeline"); await processSource(String(data.sourceFileId)); return; }
    case "anomalies.scan": { const { scanAnomalies } = await import("@/lib/anomalies"); const n = await scanAnomalies(); console.log(`[anomalies] ${n} flags`); return; }
    case "narrative.draft": { const { draftNarrative } = await import("@/lib/narratives"); await draftNarrative(data.kind as "executive_brief", String(data.period), (data.scope as Record<string, string>) ?? {}, (data.actorId as string) ?? null); return; }
    case "email.send": { const { sendMail } = await import("@/lib/mail"); await sendMail({ to: data.to as string, subject: String(data.subject), text: String(data.text) }); return; }
    case "search.index": { const { indexEntity } = await import("@/lib/search/index"); await indexEntity(String(data.type), String(data.id)); return; }
    case "search.reindex": { const { reindexAll } = await import("@/lib/search/index"); const n = await reindexAll(); console.log(`[search] reindexed ${n} docs`); return; }
    case "story.draft": { const { draftStory } = await import("@/lib/stories"); const { actorFor } = await import("@/lib/auth"); const [u] = await db.select().from(schema.users).where(eq(schema.users.id, String(data.actorId))); if (u) await draftStory(await actorFor(u), data.from as never); return; }
    default: console.warn(`[jobs] unknown job ${name}`);
  }
}
