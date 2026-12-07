import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { planTransition, availableActions, type Lifecycle } from "@/lib/lifecycle";
import { transition } from "@/lib/lifecycle-server";
import { addActual, verifyActual } from "@/lib/results";
import type { Actor } from "@/lib/rbac";
import { actorOf } from "./helpers";

const A = (role: Actor["role"], mdaId: string | null = null): Actor => ({ id: "x-" + role, role, mdaId, areaId: null, areaPath: null });
const item = (lifecycle: Lifecycle, extra = {}) => ({ lifecycle, mdaId: "m1", ...extra });

describe("lifecycle rules (pure)", () => {
  const me = A("me_directorate"), mda = A("mda_officer", "m1"), other = A("mda_officer", "m2"), admin = A("super_admin"), viewer = A("viewer");
  it("draft -> in review -> published -> archived -> published", () => {
    expect(planTransition(mda, item("draft"), "submit")).toEqual({ ok: true, to: "in_review" });
    expect(planTransition(me, item("in_review"), "publish")).toEqual({ ok: true, to: "published" });
    expect(planTransition(me, item("published"), "archive")).toEqual({ ok: true, to: "archived" });
    expect(planTransition(me, item("archived"), "republish")).toEqual({ ok: true, to: "published" });
    expect(planTransition(me, item("published"), "unpublish")).toEqual({ ok: true, to: "draft" });
    expect(planTransition(mda, item("in_review"), "return")).toEqual({ ok: true, to: "draft" });
  });
  it("invalid moves are refused", () => {
    expect(planTransition(me, item("draft"), "publish").ok).toBe(false); // must be reviewed first
    expect(planTransition(me, item("published"), "submit").ok).toBe(false);
    expect(planTransition(me, item("draft"), "restore").ok).toBe(false);
  });
  it("permissions: MDA officers cannot publish, viewers cannot edit, other MDAs are out of scope", () => {
    expect(planTransition(mda, item("in_review"), "publish").ok).toBe(false);
    expect(planTransition(viewer, item("draft"), "submit").ok).toBe(false);
    expect(planTransition(other, item("draft"), "submit").error).toMatch(/Outside/);
    expect(planTransition(mda, item("published"), "trash").ok).toBe(false);
    expect(planTransition(mda, item("draft"), "trash").ok).toBe(true);
  });
  it("trash, restore to the previous state, permanent delete for super admins only", () => {
    expect(planTransition(me, item("trashed", { prevLifecycle: "published" }), "restore")).toEqual({ ok: true, to: "published" });
    expect(planTransition(mda, item("trashed", { prevLifecycle: "published" }), "restore")).toEqual({ ok: true, to: "draft" });
    expect(planTransition(me, item("trashed"), "purge").ok).toBe(false);
    expect(planTransition(admin, item("trashed"), "purge")).toEqual({ ok: true, deleted: true });
    expect(planTransition(admin, item("draft"), "purge").ok).toBe(false);
  });
  it("UI offers only allowed actions", () => {
    expect(availableActions(mda, item("draft"))).toEqual(["submit", "trash"]);
    expect(availableActions(me, item("in_review"))).toEqual(["return", "publish", "trash"]);
    expect(availableActions(viewer, item("published"))).toEqual([]);
  });
});

describe("lifecycle on stored records", () => {
  it("content item goes through the full cycle with an audit trail", async () => {
    const mda = await actorOf("mda.works"), me = await actorOf("me.director"), admin = await actorOf("admin");
    const [c] = await db.insert(schema.contentItems).values({ kind: "news", title: "Lifecycle test", body: "x", mdaId: mda.mdaId, authorId: mda.id }).returning();
    expect(c.lifecycle).toBe("draft");
    expect((await transition(mda, "content_item", c.id, "submit")).to).toBe("in_review");
    expect((await transition(mda, "content_item", c.id, "publish")).ok).toBe(false);
    expect((await transition(me, "content_item", c.id, "publish")).to).toBe("published");
    const [pub] = await db.select().from(schema.contentItems).where(eq(schema.contentItems.id, c.id));
    expect(pub.publishedAt).toBeTruthy();
    expect((await transition(me, "content_item", c.id, "trash")).to).toBe("trashed");
    expect((await transition(me, "content_item", c.id, "restore")).to).toBe("published");
    await transition(me, "content_item", c.id, "trash");
    expect((await transition(me, "content_item", c.id, "purge")).ok).toBe(false);
    expect((await transition(admin, "content_item", c.id, "purge")).deleted).toBe(true);
    expect(await db.select().from(schema.contentItems).where(eq(schema.contentItems.id, c.id))).toHaveLength(0);
    const log = await db.select().from(schema.auditLog).where(eq(schema.auditLog.entityId, c.id));
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(["content_item.submit", "content_item.publish", "content_item.trash", "content_item.restore", "content_item.purge"]));
  });
  it("indicator values need verification and a second person to publish", async () => {
    const mda = await actorOf("mda.health"), me = await actorOf("me.director"), analyst = await actorOf("me.analyst");
    const [ind] = await db.select().from(schema.indicators).where(eq(schema.indicators.mdaId, mda.mdaId!));
    const a = await addActual(mda, { indicatorId: ind.id, period: "2099", value: 1, submit: true });
    expect(a.lifecycle).toBe("in_review");
    expect((await transition(me, "indicator_actual", a.id, "publish")).error).toMatch(/Verify/);
    await expect(verifyActual(mda, a.id)).rejects.toThrow();
    await verifyActual(me, a.id);
    expect((await transition(me, "indicator_actual", a.id, "publish")).ok).toBe(false); // verifier cannot also approve
    expect((await transition(analyst, "indicator_actual", a.id, "publish")).to).toBe("published");
  });
  it("other record types share the same workflow (project, budget line, evaluation, narrative)", async () => {
    const me = await actorOf("me.director");
    for (const type of ["project", "budget_line", "evaluation", "narrative"] as const) {
      const t = { project: schema.projects, budget_line: schema.budgetLines, evaluation: schema.evaluations, narrative: schema.narratives }[type];
      const [row] = await db.select({ id: t.id, lifecycle: t.lifecycle }).from(t).where(eq(t.lifecycle, "draft")).limit(1);
      if (!row) continue;
      expect((await transition(me, type, row.id, "submit")).to, type).toBe("in_review");
      expect((await transition(me, type, row.id, "return")).to, type).toBe("draft");
    }
  });
});
