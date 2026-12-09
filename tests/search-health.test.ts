import { describe, it, expect } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { searchDocs, visibilityWhere } from "@/lib/search/query";
import { answerFor, parseFigure } from "@/lib/search/answer";
import { runSearch } from "@/lib/search/service";
import { saveStory } from "@/lib/stories";
import { reindexAll } from "@/lib/search/index";
import { getLookups } from "@/lib/lookups";
import { getSettings } from "@/lib/settings";
import { measureTotal } from "@/lib/explore";
import { money } from "@/lib/format";
import { actorOf } from "./helpers";

const countWhere = async (w: ReturnType<typeof visibilityWhere>, extra = sql`true`) =>
  Number(((await db.execute(sql`select count(*)::int as n from search_docs where ${w} and ${extra}`)) as unknown as { n: number }[])[0].n);

describe("search visibility", () => {
  it("anonymous search never returns internal, unpublished or restricted documents", async () => {
    await reindexAll();
    const pub = visibilityWhere("public", null);
    expect(await countWhere(pub, sql`(visibility <> 'public' or not published or restricted)`)).toBe(0);
    expect(await countWhere(pub, sql`entity_type = 'evaluation'`)).toBe(0);
    const priv = await db.select({ id: schema.sourceFiles.id }).from(schema.sourceFiles).where(eq(schema.sourceFiles.visibility, "private"));
    expect(priv.length).toBeGreaterThan(0);
    for (const f of priv) expect(await countWhere(pub, sql`entity_type = 'source_file' and entity_id = ${f.id}`)).toBe(0);
    // Even a signed-in user gets the public view in public mode.
    expect(await countWhere(visibilityWhere("public", await actorOf("me.director")), sql`not published`)).toBe(0);
  });

  it("a draft story is found by staff in scope but not by the public or another MDA", async () => {
    const works = await actorOf("mda.works");
    const [p] = await db.select().from(schema.projects).where(eq(schema.projects.mdaId, works.mdaId!)).limit(1);
    const st = await saveStory(works, null, { kind: "impact", title: "Zanzibarite culvert rehabilitation", projectId: p.id });
    const q = "zanzibarite culvert";
    const hit = (hs: { entityId: string }[]) => hs.some((h) => h.entityId === st.id);
    expect(hit(await searchDocs({ q, mode: "internal", actor: works }))).toBe(true);
    expect(hit(await searchDocs({ q, mode: "internal", actor: await actorOf("me.director") }))).toBe(true);
    expect(hit(await searchDocs({ q, mode: "public", actor: null }))).toBe(false);
    expect(hit(await searchDocs({ q, mode: "internal", actor: await actorOf("mda.health") }))).toBe(false);
  });

  it("restricted (private source) documents need the upload permission", async () => {
    const restricted = sql`restricted`;
    const total = await countWhere(sql`true`, restricted);
    expect(total).toBeGreaterThan(0);
    expect(await countWhere(visibilityWhere("internal", await actorOf("viewer")), restricted)).toBe(0);
    expect(await countWhere(visibilityWhere("internal", await actorOf("me.director")), restricted)).toBe(total);
  });

  it("anonymous results link only to public pages", async () => {
    const r = await runSearch({ q: "road", mode: "public", actor: null });
    expect(r.hits.length).toBeGreaterThan(0);
    for (const h of r.hits) expect(h.href.startsWith("/open-data") || h.href.startsWith("/stories") || h.href.startsWith("/news") || h.href === "/" || h.href.startsWith("/search")).toBe(true);
  });

  it("figure answers equal the database total (no AI)", async () => {
    const lk = await getLookups(), s = await getSettings();
    const mda = lk.mdas[0];
    const q = `How much has been spent by ${mda.name}?`;
    const fig = parseFigure(q, lk);
    expect(fig?.measure).toBe("budget.spent");
    const a = await answerFor(q, [], { mode: "public", actor: null });
    const expected = money(await measureTotal(fig!.measure, fig!.f, s, lk, { publicOnly: true, base: "public" }), s.profile.currency);
    const figPart = a!.parts.find((x) => typeof x !== "string") as { text: string; href: string };
    expect(figPart.text).toBe(expected);
    expect(a!.by).toBe("rules");
    expect(figPart.href.startsWith("/open-data/explore/")).toBe(true);
  });
});

describe("health endpoint", () => {
  it("reports the database up and Redis as not configured in tests", async () => {
    const { GET } = await import("@/app/api/health/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, db: "ok", redis: "not_configured" });
  });
});

describe("search degrades gracefully", () => {
  it("returns keyword results with no AI key", async () => {
    delete process.env.REPLICATE_API_TOKEN;
    await reindexAll();
    const r = await runSearch({ q: "road", mode: "public", actor: null, answer: true });
    expect(r.groups.length).toBeGreaterThan(0);
  });

  it("an empty index returns an empty, well-formed result instead of throwing", async () => {
    await db.execute(sql`delete from search_docs`);
    const r = await runSearch({ q: "road", mode: "public", actor: null, answer: true });
    expect(r.groups).toEqual([]);
    expect(r.photos).toEqual([]);
    await reindexAll();
    const again = await runSearch({ q: "road", mode: "public", actor: null });
    expect(again.groups.length).toBeGreaterThan(0);
  });

});
