/**
 * Image privacy. The public only ever sees approved photos whose owner is published, and only the
 * metadata-free copies (publicKey / thumbKey); original uploads (with EXIF GPS) stay internal.
 * Project location comes from the project record, never from photo metadata.
 */
import { and, desc, eq, inArray, like } from "drizzle-orm";
import { db, schema } from "@/db";

export type Media = typeof schema.media.$inferSelect;

/** Is this photo allowed on public pages? */
export async function isMediaPublic(m: Media): Promise<boolean> {
  if (!m.approved || !m.contentType.startsWith("image/")) return false;
  switch (m.ownerType) {
    case "site_visit": {
      const [r] = await db.select({ st: schema.siteVisits.status, lc: schema.projects.lifecycle }).from(schema.siteVisits).innerJoin(schema.projects, eq(schema.projects.id, schema.siteVisits.projectId)).where(eq(schema.siteVisits.id, m.ownerId));
      return r?.st === "verified" && r.lc === "published";
    }
    case "citizen_report": {
      const [r] = await db.select({ mod: schema.citizenReports.moderation }).from(schema.citizenReports).where(eq(schema.citizenReports.id, m.ownerId));
      return r?.mod === "approved";
    }
    case "story": {
      const [r] = await db.select({ lc: schema.stories.lifecycle }).from(schema.stories).where(eq(schema.stories.id, m.ownerId));
      return r?.lc === "published";
    }
    case "project_cover": {
      const [r] = await db.select({ lc: schema.projects.lifecycle }).from(schema.projects).where(eq(schema.projects.id, m.ownerId));
      return r?.lc === "published";
    }
    case "mda_cover": case "area_cover": case "site_banner": case "office": return true;
    case "leader": {
      const [r] = await db.select({ v: schema.leaders.visible }).from(schema.leaders).where(eq(schema.leaders.id, m.ownerId));
      return !!r?.v;
    }
    case "me_report": {
      const [r] = await db.select({ lc: schema.meReports.lifecycle }).from(schema.meReports).where(eq(schema.meReports.id, m.ownerId));
      return r?.lc === "published";
    }
    case "content_cover": {
      const [r] = await db.select({ lc: schema.contentItems.lifecycle }).from(schema.contentItems).where(eq(schema.contentItems.id, m.ownerId));
      return r?.lc === "published";
    }
    default: return false;
  }
}

/** URL for a photo. Public pages get the stripped copy; staff get the original unless `variant` says otherwise. */
export function photoUrl(m: Pick<Media, "key" | "thumbKey" | "publicKey">, variant: "public" | "thumb" | "original" = "public") {
  const k = variant === "original" ? m.key : variant === "thumb" ? m.thumbKey ?? m.publicKey : m.publicKey ?? m.thumbKey;
  return k ? `/api/media/${k}` : null;
}

export interface Photo { id: string; url: string; thumb: string; caption: string; takenAt: Date | null; stage: string | null; lat: number | null; lng: number | null; visitId?: string }

const toPhoto = (m: Media, pub: boolean, visitId?: string): Photo | null => {
  const url = photoUrl(m, pub ? "public" : "original"), thumb = photoUrl(m, "thumb") ?? url;
  if (!url || !thumb) return null;
  // Public photos never expose capture coordinates.
  return { id: m.id, url, thumb, caption: m.caption ?? m.aiCaption ?? "", takenAt: m.takenAt ?? m.createdAt, stage: m.stage, lat: pub ? null : m.lat, lng: pub ? null : m.lng, visitId };
};

/** Photos from a project's site visits, oldest first. Public: approved photos of verified visits of a published project. */
export async function projectPhotos(projectId: string, publicOnly: boolean): Promise<Photo[]> {
  const [p] = await db.select({ lc: schema.projects.lifecycle }).from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!p || (publicOnly && p.lc !== "published")) return [];
  const visits = await db.select().from(schema.siteVisits).where(eq(schema.siteVisits.projectId, projectId)).orderBy(schema.siteVisits.visitedAt);
  const vis = publicOnly ? visits.filter((v) => v.status === "verified") : visits.filter((v) => v.status !== "rejected");
  if (!vis.length) return [];
  const ms = await db.select().from(schema.media).where(and(eq(schema.media.ownerType, "site_visit"), inArray(schema.media.ownerId, vis.map((v) => v.id))));
  const when = new Map(vis.map((v) => [v.id, v.visitedAt]));
  return ms.filter((m) => m.contentType.startsWith("image/") && (!publicOnly || m.approved))
    .sort((a, b) => +(when.get(a.ownerId) ?? 0) - +(when.get(b.ownerId) ?? 0) || +(a.createdAt) - +(b.createdAt))
    .map((m) => { const ph = toPhoto(m, publicOnly, m.ownerId); if (ph) ph.takenAt = m.takenAt ?? when.get(m.ownerId) ?? null; return ph; }).filter((x): x is Photo => !!x);
}

/** Before / during / after: explicit stages win; otherwise first visit = before, last = after. */
export function stageTimeline(photos: Photo[]) {
  if (!photos.length) return { before: null, during: [] as Photo[], after: null };
  const before = photos.find((p) => p.stage === "before") ?? photos[0];
  const after = [...photos].reverse().find((p) => p.stage === "after") ?? (photos.length > 1 ? photos[photos.length - 1] : null);
  const during = photos.filter((p) => p !== before && p !== after && (p.stage === "during" || !p.stage));
  return { before, during, after: after && after.id !== before.id ? after : null };
}

export async function mediaById(id: string | null | undefined) {
  if (!id) return null;
  const [m] = await db.select().from(schema.media).where(eq(schema.media.id, id));
  return m ?? null;
}

/** Cover image for a project / MDA / area: the chosen cover, else the latest approved verified site-visit photo. */
export async function coverFor(kind: "project" | "mda" | "area", id: string, publicOnly: boolean): Promise<string | null> {
  const row = kind === "project" ? (await db.select({ c: schema.projects.coverMediaId }).from(schema.projects).where(eq(schema.projects.id, id)))[0]
    : kind === "mda" ? (await db.select({ c: schema.mdas.coverMediaId }).from(schema.mdas).where(eq(schema.mdas.id, id)))[0]
    : (await db.select({ c: schema.areas.coverMediaId }).from(schema.areas).where(eq(schema.areas.id, id)))[0];
  const chosen = await mediaById(row?.c);
  if (chosen && (!publicOnly || (await isMediaPublic(chosen)))) return photoUrl(chosen, publicOnly ? "public" : "original");
  let projectIds: string[] = [];
  if (kind === "project") projectIds = [id];
  else if (kind === "mda") projectIds = (await db.select({ id: schema.projects.id }).from(schema.projects).where(publicOnly ? and(eq(schema.projects.mdaId, id), eq(schema.projects.lifecycle, "published")) : eq(schema.projects.mdaId, id))).map((r) => r.id);
  else {
    const [a] = await db.select({ path: schema.areas.path }).from(schema.areas).where(eq(schema.areas.id, id));
    if (a) projectIds = (await db.select({ id: schema.projects.id }).from(schema.projects).innerJoin(schema.areas, eq(schema.areas.id, schema.projects.areaId)).where(publicOnly ? and(like(schema.areas.path, `${a.path}%`), eq(schema.projects.lifecycle, "published")) : like(schema.areas.path, `${a.path}%`))).map((r) => r.id);
  }
  if (!projectIds.length) return null;
  const [m] = await db.select({ m: schema.media }).from(schema.media).innerJoin(schema.siteVisits, eq(schema.siteVisits.id, schema.media.ownerId))
    .where(and(eq(schema.media.ownerType, "site_visit"), eq(schema.media.approved, true), eq(schema.siteVisits.status, "verified"), inArray(schema.siteVisits.projectId, projectIds)))
    .orderBy(desc(schema.siteVisits.visitedAt)).limit(1);
  return m ? photoUrl(m.m, publicOnly ? "public" : "original") : null;
}

/** Covers for many projects at once (list cards, map pins): small metadata-free thumbnails. */
export async function projectCovers(ids: string[], publicOnly: boolean): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const rows = await db.select({ m: schema.media, pid: schema.siteVisits.projectId, at: schema.siteVisits.visitedAt }).from(schema.media).innerJoin(schema.siteVisits, eq(schema.siteVisits.id, schema.media.ownerId))
    .where(and(eq(schema.media.ownerType, "site_visit"), eq(schema.media.approved, true), eq(schema.siteVisits.status, "verified"), inArray(schema.siteVisits.projectId, ids))).orderBy(desc(schema.siteVisits.visitedAt));
  for (const r of rows) if (!out.has(r.pid)) { const u = photoUrl(r.m, "thumb"); if (u) out.set(r.pid, u); }
  const chosen = await db.select({ id: schema.projects.id, c: schema.projects.coverMediaId }).from(schema.projects).where(inArray(schema.projects.id, ids));
  for (const c of chosen) if (c.c) { const m = await mediaById(c.c); if (m && (!publicOnly || (await isMediaPublic(m)))) { const u = photoUrl(m, "thumb"); if (u) out.set(c.id, u); } }
  return out;
}
