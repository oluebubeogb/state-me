import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { mkdtempSync, readFileSync, statSync } from "fs";
import os from "os";
import path from "path";
import { db, schema } from "@/db";
import { filterByPeriod, parsePeriodFilter, periodLabel, periodKeywords, quarterMonths, reportSlug, type PeriodLike } from "@/lib/me-reports";
import { normaliseOffice, initials } from "@/lib/office";
import { pdfSafe } from "@/lib/pdf-text";
import { can } from "@/lib/rbac";
import { isMediaPublic } from "@/lib/media-access";
import { ensureEnvAdmin } from "@/lib/admin-bootstrap";
import { verifyPassword } from "@/lib/auth";
import { transition } from "@/lib/lifecycle-server";
import { indexEntity } from "@/lib/search/index";
import { searchDocs } from "@/lib/search/query";
import { actorOf } from "./helpers";

const R = (periodType: PeriodLike["periodType"], year: number, q: number | null = null, m: number | null = null) => ({ periodType, year, quarter: q, month: m, id: reportSlug({ periodType, year, quarter: q, month: m }) });
const rows = [R("annual", 2023), R("annual", 2024), R("quarterly", 2025, 4), R("quarterly", 2026, 1), R("quarterly", 2026, 2), R("quarterly", 2026, 3), R("monthly", 2026, null, 6), R("monthly", 2026, null, 7), R("monthly", 2026, null, 8), R("monthly", 2026, null, 9), R("monthly", 2026, null, 11)];
const ids = (x: { id: string }[]) => x.map((r) => r.id);

describe("M&E report periods (pure)", () => {
  it("labels and slugs", () => {
    expect(periodLabel({ periodType: "annual", year: 2024 })).toBe("2024");
    expect(periodLabel({ periodType: "quarterly", year: 2025, quarter: 2 })).toBe("Q2 2025");
    expect(periodLabel({ periodType: "monthly", year: 2026, month: 3 })).toBe("March 2026");
    expect(reportSlug({ periodType: "monthly", year: 2026, month: 3 })).toBe("monthly-2026-03");
  });
  it("quarters follow the fiscal year start", () => {
    expect(quarterMonths(1)).toEqual([1, 2, 3]);
    expect(quarterMonths(1, 7)).toEqual([7, 8, 9]);
    expect(quarterMonths(3, 7)).toEqual([1, 2, 3]);
  });
  it("type, year, quarter and month filters, newest first", () => {
    expect(ids(filterByPeriod(rows, { type: "annual" }))).toEqual(["annual-2024", "annual-2023"]);
    expect(ids(filterByPeriod(rows, { type: "quarterly" }))).toEqual(["quarterly-2026-q3", "quarterly-2026-q2", "quarterly-2026-q1", "quarterly-2025-q4"]);
    expect(ids(filterByPeriod(rows, { year: 2026, quarter: 3 }))).toEqual(["quarterly-2026-q3", "monthly-2026-09", "monthly-2026-08", "monthly-2026-07"]);
    expect(ids(filterByPeriod(rows, { type: "monthly", year: 2026, quarter: 3 }))).toEqual(["monthly-2026-09", "monthly-2026-08", "monthly-2026-07"]);
    expect(ids(filterByPeriod(rows, { month: 11 }))).toEqual(["monthly-2026-11"]);
    expect(filterByPeriod(rows, {}).length).toBe(rows.length);
    expect(ids(filterByPeriod(rows, {})).slice(0, 3)).toEqual(["monthly-2026-11", "quarterly-2026-q3", "monthly-2026-09"]);
  });
  it("ignores invalid filter params", () => {
    expect(parsePeriodFilter({ type: "weekly", year: "abc", quarter: "5", month: "0" })).toEqual({ type: "", year: null, quarter: null, month: null });
    expect(parsePeriodFilter({ type: "quarterly", year: "2025", quarter: "2" })).toEqual({ type: "quarterly", year: 2025, quarter: 2, month: null });
  });
  it("search keywords cover the ways people ask for a period", () => {
    const k = periodKeywords({ periodType: "quarterly", year: 2025, quarter: 2 });
    for (const w of ["Q2 2025", "Quarterly", "report", "April", "June"]) expect(k).toContain(w);
    expect(periodKeywords({ periodType: "annual", year: 2024 })).toContain("annual report 2024");
  });
});

describe("office, PDF text and permissions (pure)", () => {
  it("normalises the office profile and makes initials", () => {
    const o = normaliseOffice({ name: "Office", functions: ["a", 3, "b"], bogus: 1, enabled: "yes" });
    expect(o.name).toBe("Office");
    expect(o.functions).toEqual(["a", "3", "b"]);
    expect("bogus" in o).toBe(false);
    expect(initials("Dr. Jane A. Doe, OFR")).toBe("JD");
    expect(initials("Engr. Ada")).toBe("A");
  });
  it("writes currency symbols the PDF font lacks as the currency code", () => {
    expect(pdfSafe("Paid \u20A61.2m", { code: "NGN", symbol: "\u20A6" })).toBe("Paid NGN 1.2m");
    expect(pdfSafe("Cost $5", { code: "USD", symbol: "$" })).toBe("Cost $5");
  });
  it("only the M&E directorate and super admins manage the office", () => {
    const a = (role: "super_admin" | "me_directorate" | "mda_officer" | "viewer") => ({ id: "x", role, mdaId: null, areaId: null, areaPath: null });
    expect(can(a("super_admin"), "office.manage")).toBe(true);
    expect(can(a("me_directorate"), "office.manage")).toBe(true);
    expect(can(a("mda_officer"), "office.manage")).toBe(false);
    expect(can(a("viewer"), "office.manage")).toBe(false);
  });
});

describe("M&E reports, leaders and env admin (database)", () => {
  it("a report goes draft -> review -> published, gets a publish date and is found by period", async () => {
    const analyst = await actorOf("me.analyst"), director = await actorOf("me.director");
    const [r] = await db.insert(schema.meReports).values({ slug: "quarterly-2025-q2", title: "Quarterly M&E report", periodType: "quarterly", year: 2025, quarter: 2, summary: "Delivery in the second quarter.", body: "Findings.", highlights: [], lifecycle: "draft", authorId: analyst.id }).returning();
    expect((await transition(analyst, "me_report", r.id, "submit")).ok).toBe(true);
    const mda = await actorOf("mda.works");
    expect((await transition(mda, "me_report", r.id, "publish")).ok).toBe(false); // MDA officers cannot publish
    const pub = await transition(director, "me_report", r.id, "publish");
    expect(pub.ok).toBe(true);
    const [after] = await db.select().from(schema.meReports).where(eq(schema.meReports.id, r.id));
    expect(after.lifecycle).toBe("published");
    expect(after.publishedAt).toBeTruthy();
    const audits = await db.select().from(schema.auditLog).where(eq(schema.auditLog.entityId, r.id));
    expect(audits.length).toBeGreaterThan(0);
    await indexEntity("me_report", r.id, undefined, { embed: false });
    const hits = await searchDocs({ q: "Q2 2025 report", mode: "public", actor: null });
    expect(hits.some((h) => h.entityId === r.id)).toBe(true);
  });
  it("leader photos are public only while the leader is visible", async () => {
    const [l] = await db.insert(schema.leaders).values({ name: "A. Person", title: "Commissioner", grouping: "cabinet", visible: true }).returning();
    const [m] = await db.insert(schema.media).values({ ownerType: "leader", ownerId: l.id, key: "leader/x.jpg", contentType: "image/jpeg", filename: "x.jpg", size: 1, approved: true }).returning();
    expect(await isMediaPublic(m)).toBe(true);
    await db.update(schema.leaders).set({ visible: false }).where(eq(schema.leaders.id, l.id));
    expect(await isMediaPublic(m)).toBe(false);
  });
  it("creates the env admin once, with a generated password written to the credentials file", async () => {
    const file = path.join(mkdtempSync(path.join(os.tmpdir(), "creds-")), "admin.txt");
    expect((await ensureEnvAdmin({ username: "" })).status).toBe("skipped");
    const r1 = await ensureEnvAdmin({ username: "ops.admin", credentialsFile: file });
    expect(r1).toMatchObject({ status: "created", generated: true });
    const text = readFileSync(file, "utf8");
    const pw = /password: (\S+)/.exec(text)?.[1] ?? "";
    expect(pw.length).toBeGreaterThanOrEqual(12);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const [u] = await db.select().from(schema.users).where(eq(schema.users.username, "ops.admin"));
    expect(u.role).toBe("super_admin");
    expect(await verifyPassword(u.passwordHash, pw)).toBe(true);
    expect((await ensureEnvAdmin({ username: "ops.admin", password: "another-password-1" })).status).toBe("exists");
    const [u2] = await db.select().from(schema.users).where(eq(schema.users.username, "ops.admin"));
    expect(u2.passwordHash).toBe(u.passwordHash);
    const r3 = await ensureEnvAdmin({ username: "ops.two", password: "given-password-123" });
    expect(r3).toMatchObject({ status: "created", generated: false });
  });
});
