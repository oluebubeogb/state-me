import { describe, it, expect } from "vitest";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { uploadSource, sourceLink, sourceLinkFor, canDownloadSource, setSourceVisibility, approveItem } from "@/lib/ingest/pipeline";
import { transition } from "@/lib/lifecycle-server";
import { GET as publicFile } from "@/app/(public)/open-data/sources/[id]/file/route";
import { actorOf } from "./helpers";

const csv = (rows: string[]) => Buffer.from(rows.join("\n") + "\n");

describe("source file visibility", () => {
  it("a private source with published derived content stays hidden from the public", async () => {
    const mda = await actorOf("mda.works"), me = await actorOf("me.director");
    const f = await uploadSource(mda, { filename: "works-update.csv", body: csv(["title,body", "Bridge works resume,The contractor is back on site."]), visibility: "private", intent: "narrative" });
    const [it] = await db.select().from(schema.ingestItems).where(eq(schema.ingestItems.sourceFileId, f.id));
    expect(it).toBeTruthy();
    const rec = await approveItem(me, it.id, { kind: "news", title: "Bridge works resume", body: "Back on site." });
    expect(rec.type).toBe("content_item");
    const [c] = await db.select().from(schema.contentItems).where(eq(schema.contentItems.id, rec.id));
    expect(c.lifecycle).toBe("draft"); // generated content starts as a draft
    expect(c.sourceFileId).toBe(f.id);
    expect(c.sourceRef).toMatch(/^page:\d+$/);
    await transition(me, "content_item", c.id, "submit");
    expect((await transition(me, "content_item", c.id, "publish")).to).toBe("published");

    // Public viewer: no file name, no link.
    const pub = await sourceLink(c.sourceFileId, c.sourceRef, null);
    expect(pub).toEqual({ visible: false, label: "Source: internal document", href: null, ref: null });
    expect(JSON.stringify(pub)).not.toContain("works-update");
    expect(canDownloadSource(f, null)).toBe(false);
    const res = await publicFile(new Request("http://x"), { params: Promise.resolve({ id: f.id }) });
    expect(res.status).toBe(404);

    // Authorised staff in scope see and can download it; staff of another MDA cannot.
    const staff = await sourceLink(c.sourceFileId, c.sourceRef, mda);
    expect(staff?.visible).toBe(true);
    expect(staff?.href).toBe(`/sources/${f.id}`);
    const otherMda = await actorOf("mda.health");
    expect(sourceLinkFor(f, null, otherMda).visible).toBe(false);
    expect(canDownloadSource(f, otherMda)).toBe(false);

    // Flip to public: now the open-data link works for everyone.
    await setSourceVisibility(me, f.id, "public");
    const now = await sourceLink(c.sourceFileId, c.sourceRef, null);
    expect(now?.visible).toBe(true);
    expect(now?.href).toBe(`/open-data/sources/${f.id}`);
    expect((await publicFile(new Request("http://x"), { params: Promise.resolve({ id: f.id }) })).status).toBe(200);
    const log = await db.select().from(schema.auditLog).where(and(eq(schema.auditLog.entityId, f.id)));
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(["source_file.upload"]));
  });

  it("the demo's private PDF powers a published news item without leaking", async () => {
    const [row] = await db.select({ c: schema.contentItems, f: schema.sourceFiles }).from(schema.contentItems).innerJoin(schema.sourceFiles, eq(schema.sourceFiles.id, schema.contentItems.sourceFileId)).where(and(eq(schema.contentItems.lifecycle, "published"), eq(schema.sourceFiles.visibility, "private")));
    expect(row).toBeTruthy();
    expect((await sourceLink(row.c.sourceFileId, row.c.sourceRef, null))?.visible).toBe(false);
  });

  it("only authorised roles may change visibility", async () => {
    const me = await actorOf("me.director"), viewer = await actorOf("viewer");
    const f = await uploadSource(me, { filename: "v.csv", body: csv(["a,b", "1,2"]), visibility: "public" });
    await expect(setSourceVisibility(viewer, f.id, "private")).rejects.toThrow();
  });
});
