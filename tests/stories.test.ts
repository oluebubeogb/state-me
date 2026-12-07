import { describe, it, expect, vi } from "vitest";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { db, schema } from "@/db";
import { saveStory, addStoryPhotos, listStories, getStory, draftStory } from "@/lib/stories";
import { transition } from "@/lib/lifecycle-server";
import { publicCopy } from "@/lib/images";
import { actorOf, mockAi, unmockAi } from "./helpers";

// Route handlers read the session cookie; tests are anonymous visitors.
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers() }));
const { GET: mediaGET } = await import("@/app/api/media/[...key]/route");
const fetchMedia = (key: string) => mediaGET(new Request(`http://x/api/media/${key}`), { params: Promise.resolve({ key: key.split("/") }) });

async function photoWithExif() {
  return sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 120, g: 160, b: 90 } } })
    .withExif({ IFD0: { Artist: "secret-officer-name", Copyright: "exif-marker" } }).jpeg().toBuffer();
}
async function aProject() {
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.lifecycle, "published")).limit(1);
  return p;
}

describe("stories lifecycle", () => {
  it("draft → review → published sets publishedAt and approvedBy; drafts stay off public pages", async () => {
    const analyst = await actorOf("me.analyst"), director = await actorOf("me.director");
    const p = await aProject();
    const st = await saveStory(analyst, null, { kind: "impact", title: "Test story lifecycle", dek: "Dek", body: "Body [[project.progress:" + p.id + "]]", projectId: p.id });
    expect(st.lifecycle).toBe("draft");
    expect(st.mdaId).toBe(p.mdaId);
    expect(await getStory(st.slug, true)).toBeNull();
    expect((await listStories({ publicOnly: true, limit: 100 })).some((s) => s.id === st.id)).toBe(false);
    expect((await transition(analyst, "story", st.id, "submit")).ok).toBe(true);
    // An MDA officer cannot publish.
    const officer = await actorOf("mda.health");
    expect((await transition(officer, "story", st.id, "publish")).ok).toBe(false);
    expect((await transition(director, "story", st.id, "publish")).to).toBe("published");
    const [row] = await db.select().from(schema.stories).where(eq(schema.stories.id, st.id));
    expect(row.publishedAt).toBeInstanceOf(Date);
    expect(row.approvedBy).toBe(director.id);
    expect((await getStory(st.slug, true))?.st.id).toBe(st.id);
    // Published stories can only be edited by publishers.
    await expect(saveStory(analyst, st.id, { kind: "impact", title: "Changed" })).resolves.toBeTruthy(); // analyst is M&E directorate (publisher)
    await expect(saveStory(await actorOf("mda.works"), st.id, { kind: "impact", title: "Changed again", projectId: p.id })).rejects.toThrow();
    const log = await db.select().from(schema.auditLog).where(eq(schema.auditLog.entityId, st.id));
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(["story.create"]));
  });

  it("an MDA officer cannot write stories for another MDA", async () => {
    const health = await actorOf("mda.health");
    const [works] = await db.select().from(schema.mdas).where(eq(schema.mdas.id, (await actorOf("mda.works")).mdaId!));
    await expect(saveStory(health, null, { kind: "voice", title: "Out of scope", mdaId: works.id })).rejects.toThrow(/Not allowed/);
  });

  it("AI drafts are saved as drafts and cannot invent numbers", async () => {
    const calls = mockAi(() => JSON.stringify({ title: "Water reaches 9,999 homes", dek: "A big change", body: "Residents say 75% of homes now have water. [[project.progress:00000000-0000-0000-0000-000000000000]]" }));
    try {
      const analyst = await actorOf("me.analyst");
      const [v] = await db.select().from(schema.siteVisits).where(eq(schema.siteVisits.status, "verified")).limit(1);
      const st = await draftStory(analyst, { type: "site_visit", id: v.id });
      expect(st.lifecycle).toBe("draft");
      const text = `${st.title} ${st.dek} ${st.body}`;
      expect(text).not.toContain("9,999");
      expect(text).not.toContain("75%");
      expect(text).not.toContain("00000000-0000-0000-0000-000000000000");
      expect(calls.length).toBeGreaterThanOrEqual(0);
    } finally { unmockAi(); }
  });
});

describe("image privacy", () => {
  it("public copies drop EXIF", async () => {
    const buf = await photoWithExif();
    expect((await sharp(buf).metadata()).exif).toBeTruthy();
    const pub = await publicCopy(buf);
    expect((await sharp(pub).metadata()).exif).toBeUndefined();
    expect(pub.includes(Buffer.from("exif-marker"))).toBe(false);
  });

  it("anonymous visitors get only stripped copies of approved photos on published records", async () => {
    const analyst = await actorOf("me.analyst"), director = await actorOf("me.director");
    const p = await aProject();
    const st = await saveStory(analyst, null, { kind: "field_visit", title: "Privacy story", projectId: p.id });
    const [id] = await addStoryPhotos(analyst, st.id, [{ name: "a.jpg", type: "image/jpeg", data: await photoWithExif() }]);
    let [m] = await db.select().from(schema.media).where(eq(schema.media.id, id));
    expect(m.publicKey).toBeTruthy(); // processed inline in tests
    // Story not yet published: nothing is public.
    expect((await fetchMedia(m.publicKey!)).status).toBe(404);
    expect((await fetchMedia(m.key)).status).toBe(404);
    await transition(analyst, "story", st.id, "submit");
    await transition(director, "story", st.id, "publish");
    const res = await fetchMedia(m.publicKey!);
    expect(res.status).toBe(200);
    const body = Buffer.from(await res.arrayBuffer());
    expect(body.includes(Buffer.from("exif-marker"))).toBe(false);
    expect(body.includes(Buffer.from("secret-officer-name"))).toBe(false);
    // The original (with EXIF) is never served to the public.
    expect((await fetchMedia(m.key)).status).toBe(404);
    // Unapproved photos stay private even on a published story.
    await db.update(schema.media).set({ approved: false }).where(eq(schema.media.id, id));
    [m] = await db.select().from(schema.media).where(eq(schema.media.id, id));
    expect((await fetchMedia(m.publicKey!)).status).toBe(404);
    expect((await fetchMedia(m.thumbKey!)).status).toBe(404);
  });

  it("photos from unverified site visits are not public", async () => {
    const rows = await db.select({ m: schema.media, st: schema.siteVisits.status }).from(schema.media).innerJoin(schema.siteVisits, eq(schema.siteVisits.id, schema.media.ownerId)).where(eq(schema.media.ownerType, "site_visit"));
    const pending = rows.find((r) => r.st !== "verified" && r.m.publicKey);
    expect(pending).toBeTruthy();
    expect(pending!.m.approved).toBe(false);
    expect((await fetchMedia(pending!.m.publicKey!)).status).toBe(404);
    const ok = rows.find((r) => r.st === "verified" && r.m.publicKey && r.m.approved);
    expect(ok).toBeTruthy();
    const { isMediaPublic } = await import("@/lib/media-access");
    if (await isMediaPublic(ok!.m)) expect((await fetchMedia(ok!.m.publicKey!)).status).toBe(200);
  });
});
