import { describe, it, expect } from "vitest";
import { can, scopeOf, inScope, canOn, canReview, roleLabel, type Actor } from "@/lib/rbac";
import { loadFacts, explore } from "@/lib/explore";
import { loadSettings } from "@/lib/settings";
import { loadLookups } from "@/lib/lookups";
import { actorOf } from "./helpers";

const A = (role: Actor["role"], extra: Partial<Actor> = {}): Actor => ({ id: "u-" + role, role, mdaId: null, areaId: null, areaPath: null, ...extra });

describe("RBAC (pure)", () => {
  it("permission matrix", () => {
    expect(can(A("super_admin"), "settings.manage")).toBe(true);
    expect(can(A("me_directorate"), "settings.manage")).toBe(false);
    expect(can(A("mda_officer"), "content.publish")).toBe(false);
    expect(can(A("me_directorate"), "content.publish")).toBe(true);
    expect(can(A("field_officer"), "visit.create")).toBe(true);
    expect(can(A("field_officer"), "ingest.upload")).toBe(false);
    expect(can(A("viewer"), "data.read")).toBe(true);
    expect(can(A("viewer"), "budget.edit")).toBe(false);
    expect(can(null, "data.read")).toBe(false);
  });
  it("scopes: statewide roles see everything, scoped roles their slice", () => {
    expect(scopeOf(A("me_directorate"))).toEqual({});
    expect(scopeOf(A("mda_officer", { mdaId: "m1" }))).toEqual({ mdaId: "m1" });
    expect(scopeOf(A("lga_officer", { areaPath: "/a/" }))).toEqual({ areaPath: "/a/" });
    const lost = scopeOf(A("mda_officer"));
    expect(lost.mdaId).toBeDefined(); // unassigned scoped user sees nothing
    expect(inScope(A("lga_officer", { areaPath: "/a/" }), { areaPath: "/a/b/" })).toBe(true);
    expect(inScope(A("lga_officer", { areaPath: "/a/" }), { areaPath: "/c/" })).toBe(false);
    expect(canOn(A("mda_officer", { mdaId: "m1" }), "project.edit", { mdaId: "m2" })).toBe(false);
    expect(canOn(A("mda_officer", { mdaId: "m1" }), "project.edit", { mdaId: "m1" })).toBe(true);
  });
  it("four-eyes rule", () => {
    const me = A("me_directorate");
    expect(canReview(me, "verify", { submittedBy: me.id })).toBe(false);
    expect(canReview(me, "verify", { submittedBy: "other" })).toBe(true);
    expect(canReview(me, "approve", { submittedBy: "other", verifiedBy: me.id })).toBe(false);
    expect(canReview(A("mda_officer", { mdaId: "m" }), "verify", { submittedBy: "x", mdaId: "m" })).toBe(false);
  });
  it("role labels use the configured level name", () => {
    expect(roleLabel("lga_officer", "District")).toContain("District");
  });
});

describe("RBAC scoping of data", () => {
  it("an MDA officer only sees facts of their MDA; totals shrink accordingly", async () => {
    const s = await loadSettings(); const lk = await loadLookups();
    const officer = await actorOf("mda.works");
    const all = await loadFacts("projects.count", s, { publicOnly: false, base: "internal", actor: await actorOf("me.director") });
    const mine = await loadFacts("projects.count", s, { publicOnly: false, base: "internal", actor: officer });
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.length).toBeLessThan(all.length);
    expect(mine.every((f) => f.dims.mda === officer.mdaId)).toBe(true);
    const b = await explore("budget.revised", {}, s, lk, { publicOnly: false, base: "internal", actor: officer }, "mda");
    expect(b.groups.map((g) => g.key)).toEqual([officer.mdaId]);
  });
  it("an area officer only sees records under their area", async () => {
    const s = await loadSettings();
    const officer = await actorOf("lga.officer");
    expect(officer.areaPath).toBeTruthy();
    const facts = await loadFacts("reports.count", s, { publicOnly: false, base: "internal", actor: officer });
    expect(facts.every((f) => (f.areaPath ?? "").startsWith(officer.areaPath!))).toBe(true);
  });
});
