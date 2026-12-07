import { describe, it, expect } from "vitest";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { randomUUID } from "crypto";
import { db, schema } from "@/db";
import { saveVisit, reviewVisit } from "@/lib/projects";
import { dataset, DATASETS, type DatasetKey } from "@/lib/open-data";
import { measureTotal } from "@/lib/explore";
import { loadSettings } from "@/lib/settings";
import { loadLookups } from "@/lib/lookups";
import { scopeOf } from "@/lib/rbac";
import { actorOf } from "./helpers";

describe("offline site visits sync", () => {
  it("a queued visit with geotagged photos syncs once, even if retried, and verification updates progress", async () => {
    const field = await actorOf("field.officer"), boss = await actorOf("me.director");
    const sc = scopeOf(field);
    const [p] = await db.select({ p: schema.projects, path: schema.areas.path }).from(schema.projects).leftJoin(schema.areas, eq(schema.areas.id, schema.projects.areaId))
      .then((rows) => rows.filter((r) => (!sc.mdaId || r.p.mdaId === sc.mdaId) && (!sc.areaPath || (r.path ?? "").startsWith(sc.areaPath)) && r.p.lat != null));
    expect(p).toBeTruthy();
    const img = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 200, g: 120, b: 40 } } }).jpeg().toBuffer();
    const input = { clientId: randomUUID(), projectId: p.p.id, visitedAt: new Date().toISOString(), lat: p.p.lat, lng: p.p.lng, accuracyM: 8, physicalProgress: 63, observations: "Roofing under way.", photos: [{ name: "a.jpg", type: "image/jpeg", data: img, lat: p.p.lat, lng: p.p.lng, takenAt: new Date().toISOString() }] };
    const first = await saveVisit(field, input);
    const retry = await saveVisit(field, input);
    expect(first.duplicate).toBe(false);
    expect(retry).toEqual({ id: first.id, duplicate: true });
    const photos = await db.select().from(schema.media).where(and(eq(schema.media.ownerType, "site_visit"), eq(schema.media.ownerId, first.id)));
    expect(photos).toHaveLength(1);
    expect(photos[0].phash).toBeTruthy(); // processed by the (inline) worker job
    expect(photos[0].lat).toBe(p.p.lat);
    const check = await db.select().from(schema.aiSuggestions).where(and(eq(schema.aiSuggestions.kind, "visit.check"), eq(schema.aiSuggestions.entityId, first.id)));
    expect(check.length).toBe(1);
    await expect(reviewVisit(field, first.id, "verified")).rejects.toThrow();
    await reviewVisit(boss, first.id, "verified");
    const [after] = await db.select().from(schema.projects).where(eq(schema.projects.id, p.p.id));
    expect(after.physicalProgress).toBe(63);
  });
  it("visits outside the officer's scope are refused", async () => {
    const works = await actorOf("mda.works");
    const [other] = await db.select().from(schema.projects).where(eq(schema.projects.mdaId, (await actorOf("mda.health")).mdaId!));
    await expect(saveVisit(works, { clientId: randomUUID(), projectId: other.id, visitedAt: new Date().toISOString() })).rejects.toThrow(/Not allowed/);
  });
});

describe("open data downloads", () => {
  it("contain published data only and no personal details", async () => {
    const s = await loadSettings(); const lk = await loadLookups();
    const projects = await dataset("projects");
    expect(projects.rows.length).toBe(await measureTotal("projects.count", {}, s, lk, { publicOnly: true, base: "public" }));
    const reports = await dataset("citizen-reports");
    const text = JSON.stringify(reports);
    const pii = await db.select({ e: schema.citizenReports.email, ph: schema.citizenReports.phone, n: schema.citizenReports.reporterName }).from(schema.citizenReports);
    for (const x of pii) for (const v of [x.e, x.ph, x.n]) if (v) expect(text).not.toContain(v);
    expect(reports.header).not.toContain("email");
    for (const k of Object.keys(DATASETS) as DatasetKey[]) { const d = await dataset(k); expect(d.rows.every((r) => r.length === d.header.length), k).toBe(true); }
  });
  it("budget dataset totals match the public drill-down", async () => {
    const s = await loadSettings(); const lk = await loadLookups();
    const d = await dataset("budget-lines");
    const i = d.header.indexOf("spent");
    const sum = d.rows.reduce((a, r) => a + Number(r[i]), 0);
    expect(sum).toBeCloseTo(await measureTotal("budget.spent", {}, s, lk, { publicOnly: true, base: "public" }), 2);
  });
});
