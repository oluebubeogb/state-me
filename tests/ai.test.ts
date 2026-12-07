import { describe, it, expect, afterEach } from "vitest";
import { eq, and, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ask, routeByRules } from "@/lib/qa";
import { detect } from "@/lib/anomalies";
import { draftNarrative } from "@/lib/narratives";
import { runModel, aiConfigured } from "@/lib/ai/replicate";
import type { VisitCheckPayload } from "@/lib/ai/features";
import { explore } from "@/lib/explore";
import { loadSettings } from "@/lib/settings";
import { loadLookups } from "@/lib/lookups";
import { actorOf, mockAi, unmockAi } from "./helpers";

describe("AI features work without a key and only suggest", () => {
  afterEach(() => unmockAi());

  it("no key: AI is off and nothing is called", async () => {
    expect(aiConfigured()).toBe(false);
    const r = await runModel("test", "text", { prompt: "hi" });
    expect(r.ok).toBe(false);
  });

  it("Q&A answers from database queries and lists its source rows", async () => {
    const me = await actorOf("me.director");
    const a = await ask("Which MDAs have the lowest budget performance?", me);
    expect(a.intent).toBe("budget_perf_low");
    expect(a.routedBy).toBe("rules");
    expect(a.rows.length).toBeGreaterThan(0);
    expect(a.rows.every((r) => r.href.startsWith("/explore/budget.spent?"))).toBe(true);
    // The first row's percentage is the real spent / budget from the drill engine.
    const s = await loadSettings(); const lk = await loadLookups();
    const fy = lk.fys.find((y) => y.isCurrent)!.id;
    const b = await explore("budget.revised", { fy }, s, lk, { publicOnly: false, base: "internal" }, "mda");
    const sp = await explore("budget.spent", { fy }, s, lk, { publicOnly: false, base: "internal" }, "mda");
    const first = b.groups.find((g) => g.label === a.rows[0].label)!;
    const perf = ((sp.groups.find((g) => g.key === first.key)?.value ?? 0) / first.value) * 100;
    expect(a.rows[0].value.startsWith(`${perf.toFixed(1)}%`)).toBe(true);
    expect(a.answer).toContain(a.rows[0].label);
  });

  it("Q&A respects the asker's scope", async () => {
    const officer = await actorOf("mda.works");
    const a = await ask("Which MDAs have the lowest budget performance?", officer);
    const lk = await loadLookups();
    const m = lk.mdas.find((x) => x.id === officer.mdaId)!;
    expect(a.rows).toHaveLength(1);
    expect([m.name, m.shortName]).toContain(a.rows[0].label);
  });

  it("routing rules pick sensible queries", () => {
    expect(routeByRules("where are projects stalled", ["district"])).toBe("stalled_by_area");
    expect(routeByRules("which indicators are off track", [])).toBe("indicators_off_track");
    expect(routeByRules("largest projects by contract sum", [])).toBe("largest_projects");
  });

  it("with mocked AI, routing and wording come from the model but rows still come from the database", async () => {
    const me = await actorOf("me.director");
    const calls = mockAi((p) => (p.includes("Pick the query") ? '{"intent":"largest_projects"}' : "The largest project is listed first in the rows."));
    const a = await ask("what are our biggest commitments?", me);
    expect(calls.length).toBe(2);
    expect(a.intent).toBe("largest_projects");
    expect(a.routedBy).toBe("ai");
    expect(a.phrasedBy).toBe("ai");
    const [{ max }] = await db.select({ max: sql<number>`max(${schema.projects.contractSum})` }).from(schema.projects).where(sql`${schema.projects.lifecycle} <> 'trashed'`);
    expect(a.rows[0].href).toMatch(/^\/projects\//);
    const [top] = await db.select().from(schema.projects).where(eq(schema.projects.contractSum, Number(max)));
    expect(a.rows[0].label).toContain(top.code);
  });

  it("an invalid AI route falls back to rules", async () => {
    const me = await actorOf("me.director");
    mockAi(() => '{"intent":"drop_tables"}');
    const a = await ask("where are projects stalled?", me);
    expect(a.intent).toBe("stalled_by_area");
    expect(a.routedBy).toBe("rules");
  });

  it("anomaly rules", () => {
    const base = { id: "p", code: "P-1", title: "t", status: "ongoing", contractSum: 100, paid: 0, spent: 0, startDate: "2026-01-01", endDate: "2026-12-31", lastProgressAt: new Date("2026-06-01") };
    const today = new Date("2026-07-01");
    const rules = { stalledDays: 90, spendProgressGap: 30 };
    expect(detect({ ...base, physicalProgress: 10, paid: 80 }, rules, today).map((h) => h.rule)).toContain("payment_above_progress");
    expect(detect({ ...base, physicalProgress: 10, paid: 0, spent: 70 }, rules, today).map((h) => h.rule)).toContain("spend_vs_progress");
    expect(detect({ ...base, physicalProgress: 40, lastProgressAt: new Date("2026-01-15") }, rules, today).map((h) => h.rule)).toContain("stalled");
    expect(detect({ ...base, physicalProgress: 40, endDate: "2026-05-01" }, rules, today).map((h) => h.rule)).toContain("overdue");
    expect(detect({ ...base, physicalProgress: 45, paid: 50 }, rules, today)).toEqual([]);
  });

  it("the demo seed flagged anomalies and the reused site photo", async () => {
    const an = await db.select().from(schema.anomalies);
    expect(new Set(an.map((a) => a.rule)).size).toBeGreaterThanOrEqual(2);
    const sugg = await db.select().from(schema.aiSuggestions).where(eq(schema.aiSuggestions.kind, "visit.check"));
    const reused = sugg.filter((x) => (x.payload as VisitCheckPayload).photos.some((p) => p.reusedFrom));
    const far = sugg.filter((x) => (x.payload as VisitCheckPayload).photos.some((p) => p.farFromSite));
    expect(reused.length).toBeGreaterThan(0);
    expect(far.length).toBeGreaterThan(0);
  });

  it("narrative drafts use only database figures; AI rewrites are drafts logged with cost", async () => {
    const lk = await loadLookups();
    const fy = lk.fys.find((y) => y.isCurrent)!;
    const n = await draftNarrative("budget_quarter", fy.label, {}, null);
    expect(n.source).toBe("rules");
    expect(n.lifecycle).toBe("draft");
    expect(n.body).toMatch(/budget performance of [\d.]+%/);
    mockAi(() => "AI wording: the state released and spent funds as shown in the figures provided, with performance as stated in the facts table above.");
    const m = await draftNarrative("executive_brief", fy.label, {}, null);
    expect(m.source).toBe("ai");
    expect(m.lifecycle).toBe("draft");
    const logs = await db.select().from(schema.auditLog).where(and(eq(schema.auditLog.action, "ai.narrative.draft")));
    expect(logs.some((l) => (l.costUsd ?? 0) > 0)).toBe(true);
  });
});
