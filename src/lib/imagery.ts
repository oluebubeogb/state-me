/** State hero images (from settings) and public photo feeds. All public URLs are metadata-free copies. */
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { photoUrl } from "./media-access";

export type HeroSlot = "home" | "open_data" | "stories" | "about";
export interface Imagery { heroes: Partial<Record<HeroSlot, { mediaId: string; caption?: string }>> }

export async function getImagery(): Promise<Imagery> {
  const [r] = await db.select().from(schema.settings).where(eq(schema.settings.key, "imagery"));
  const v = (r?.value as Partial<Imagery> | undefined) ?? {};
  return { ...v, heroes: v.heroes ?? {} };
}

/** Hero for a public page: the image chosen in settings, else the latest public site-visit photo, else none (gradient). */
export async function heroFor(slot: HeroSlot): Promise<{ url: string; caption: string } | null> {
  const im = await getImagery();
  const h = im.heroes[slot] ?? im.heroes.home;
  if (h) {
    const [m] = await db.select().from(schema.media).where(eq(schema.media.id, h.mediaId));
    const url = m ? photoUrl(m, "public") : null;
    if (url) return { url, caption: h.caption ?? m?.caption ?? "" };
  }
  const [p] = await publicPhotos(1);
  return p ? { url: p.url, caption: p.caption } : null;
}

/** Latest approved photos from verified visits of published projects. */
export async function publicPhotos(limit = 8) {
  const rows = await db.select({ m: schema.media, p: schema.projects, area: schema.areas.name }).from(schema.media)
    .innerJoin(schema.siteVisits, eq(schema.siteVisits.id, schema.media.ownerId)).innerJoin(schema.projects, eq(schema.projects.id, schema.siteVisits.projectId)).leftJoin(schema.areas, eq(schema.areas.id, schema.projects.areaId))
    .where(and(eq(schema.media.ownerType, "site_visit"), eq(schema.media.approved, true), eq(schema.siteVisits.status, "verified"), eq(schema.projects.lifecycle, "published")))
    .orderBy(desc(schema.siteVisits.visitedAt)).limit(limit * 3);
  const seen = new Set<string>(), out: { id: string; url: string; thumb: string; caption: string; href: string; place: string }[] = [];
  for (const r of rows) {
    const url = photoUrl(r.m, "public"), thumb = photoUrl(r.m, "thumb");
    if (!url || !thumb || seen.has(r.m.phash ?? r.m.id)) continue;
    seen.add(r.m.phash ?? r.m.id);
    out.push({ id: r.m.id, url, thumb, caption: r.m.caption || r.m.aiCaption || r.p.title, href: `/open-data/projects/${r.p.id}#photos`, place: r.area ?? "" });
    if (out.length >= limit) break;
  }
  return out;
}

export async function setHero(slot: HeroSlot, mediaId: string | null, caption?: string) {
  const im = await getImagery();
  if (mediaId) im.heroes[slot] = { mediaId, caption }; else delete im.heroes[slot];
  await db.insert(schema.settings).values({ key: "imagery", value: im }).onConflictDoUpdate({ target: schema.settings.key, set: { value: im, updatedAt: new Date() } });
}
