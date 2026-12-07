import { describe, it, expect, afterEach } from "vitest";
import { and, eq, desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { submitReport, trackReport, triageReport, updateReportStatus } from "@/lib/citizen";
import { suggestTriage, type TriagePayload } from "@/lib/ai/features";
import { loadSettings } from "@/lib/settings";
import { explore } from "@/lib/explore";
import { loadLookups } from "@/lib/lookups";
import { actorOf, mockAi, unmockAi } from "./helpers";

const ip = () => "ip-" + Math.random().toString(36).slice(2);
const base = async () => ({ category: (await loadSettings()).citizenCategories[0], title: "Broken water pipe", description: "Water has been leaking near the market for two weeks.", elapsed: 30 });

describe("citizen report flow", () => {
  afterEach(() => unmockAi());

  it("submit -> track (no personal data) -> triage -> MDA update -> public on open data", async () => {
    const r = await submitReport({ ...(await base()), reporterName: "Ada", phone: "0800000000", email: "ada@example.org", wantsFollowUp: true }, ip());
    expect(r.ok).toBe(true);
    expect(r.code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const t = await trackReport(r.code!.toLowerCase());
    expect(t?.status).toBe("new");
    expect(JSON.stringify(t)).not.toMatch(/Ada|0800000000|example\.org/);
    expect(t?.description).toBeNull(); // not moderated yet

    const me = await actorOf("me.director");
    const lk = await loadLookups();
    const mda = lk.mdas[0];
    await triageReport(me, r.id!, { mdaId: mda.id, moderation: "approved", urgency: "high" });
    const after = await trackReport(r.code!);
    expect(after?.status).toBe("assigned");
    expect(after?.mdaName).toBe(mda.name);
    expect(after?.description).toContain("leaking");

    // An officer of another MDA may not respond; the assigned MDA may. Internal notes stay internal.
    const officerOther = await actorOf("mda.health");
    const officer = (await actorOf("mda.works"));
    const [own] = await db.select().from(schema.users).where(eq(schema.users.username, "mda.works"));
    await triageReport(me, r.id!, { mdaId: own.mdaId });
    await expect(updateReportStatus(officerOther, r.id!, "in_progress", "x")).rejects.toThrow();
    await updateReportStatus(officer, r.id!, "in_progress", "Internal: crew booked", false);
    await updateReportStatus(officer, r.id!, "resolved", "The pipe was repaired.");
    const done = await trackReport(r.code!);
    expect(done?.status).toBe("resolved");
    expect(done?.updates.map((u) => u.note)).toContain("The pipe was repaired.");
    expect(done?.updates.map((u) => u.note)).not.toContain("Internal: crew booked");

    // Follow-up was requested: an email was queued (written to the outbox without SMTP).
    const s = await loadSettings();
    const pub = await explore("reports.count", {}, s, lk, { publicOnly: true, base: "public" }, "record");
    expect(pub.groups.some((g) => g.key === r.id)).toBe(true);
  });

  it("honeypot and instant submissions are marked as spam and never published", async () => {
    const a = await submitReport({ ...(await base()), website: "http://spam.example" }, ip());
    const b = await submitReport({ ...(await base()), elapsed: 1 }, ip());
    for (const x of [a, b]) {
      const [row] = await db.select().from(schema.citizenReports).where(eq(schema.citizenReports.id, x.id!));
      expect(row.moderation).toBe("spam");
      expect(row.status).toBe("rejected");
    }
  });

  it("validates input and categories", async () => {
    expect((await submitReport({ ...(await base()), title: "x" }, ip())).ok).toBe(false);
    expect((await submitReport({ ...(await base()), category: "Not a category" }, ip())).ok).toBe(false);
  });

  it("rate limits per connection", async () => {
    const s = await loadSettings();
    const who = ip();
    const results = [];
    for (let i = 0; i < s.rules.citizenRateLimitPerHour + 1; i++) results.push(await submitReport({ ...(await base()), title: `Report number ${i}`, description: `Different description ${i} for the rate limit test.` }, who));
    expect(results.slice(0, -1).every((r) => r.ok)).toBe(true);
    expect(results.at(-1)!.ok).toBe(false);
    expect(results.at(-1)!.error).toMatch(/Too many/);
  });

  it("flags likely duplicates", async () => {
    const lk = await loadLookups();
    const d = { ...(await base()), areaId: lk.areas.find((a) => a.level === 1)!.id, title: "Streetlight out on main road", description: "The streetlight beside the clinic on main road has been off for a month." };
    const first = await submitReport(d, ip());
    const second = await submitReport(d, ip());
    expect(second.duplicateOf).toBe(first.id);
  });

  it("triage suggestion works without AI (rules) and with mocked AI incl. translation; a human must accept", async () => {
    const r = await submitReport({ ...(await base()), title: "Ruwa baya zuwa", description: "Famfon ruwa na makarantar ya lalace tun makonni biyu." }, ip());
    const rules = await suggestTriage(r.id!);
    expect(rules?.source).toBe("rules");
    const lk = await loadLookups();
    const s = await loadSettings();
    const calls = mockAi(() => JSON.stringify({ category: s.citizenCategories[1], sector: lk.sectors[0].code, mda: lk.mdas[1].code, urgency: "high", spam: false, abuse: false, language: "ha", english: "The school water pump has been broken for two weeks.", reason: "water supply" }));
    const ai = await suggestTriage(r.id!);
    expect(calls.length).toBe(1);
    expect(ai?.source).toBe("ai");
    const p = ai!.payload as TriagePayload;
    expect(p.english).toMatch(/water pump/);
    expect(p.mdaId).toBe(lk.mdas[1].id);
    expect(ai?.status).toBe("pending");
    const [row] = await db.select().from(schema.citizenReports).where(eq(schema.citizenReports.id, r.id!));
    expect(row.mdaId).toBeNull(); // nothing applied until a person accepts
    const [log] = await db.select().from(schema.auditLog).where(and(eq(schema.auditLog.action, "ai.report.triage"), eq(schema.auditLog.entityId, r.id!))).orderBy(desc(schema.auditLog.at));
    expect(log.costUsd).toBeGreaterThan(0);
  });
});
