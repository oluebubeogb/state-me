"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { mustCan, hashPassword } from "@/lib/auth";
import { loadSettings, setSetting } from "@/lib/settings";
import { importCsv, upsertFiscalYear } from "@/lib/state-config";
import { audit } from "@/lib/audit";
import { ROLES, type Role } from "@/lib/rbac";

const back = (path: string, msg: string) => redirect(`${path}?msg=${encodeURIComponent(msg)}`);

export async function saveRules(fd: FormData) {
  const v = await mustCan("settings.manage");
  const s = await loadSettings();
  const n = (k: keyof typeof s.rules) => { const x = Number(fd.get(k)); return Number.isFinite(x) && x >= 0 ? x : s.rules[k]; };
  const rules = { ragGreenGap: n("ragGreenGap"), ragAmberGap: n("ragAmberGap"), stalledDays: n("stalledDays"), citizenRateLimitPerHour: n("citizenRateLimitPerHour"), uploadMaxMb: Math.min(100, n("uploadMaxMb")), spendProgressGap: n("spendProgressGap") };
  await setSetting("rules", rules);
  const cats = String(fd.get("categories") ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  if (cats.length) await setSetting("citizenCategories", cats);
  const levels = String(fd.get("levels") ?? "").split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((x) => x[0]).map(([key, label, plural]) => ({ key, label: label || key, plural: plural || `${label || key}s` }));
  if (levels.length) await setSetting("areaLevels", levels);
  await audit({ actorId: v.user.id, action: "settings.rules", entityType: "settings", entityId: "rules", before: { rules: s.rules, categories: s.citizenCategories, levels: s.areaLevels }, after: { rules, categories: cats, levels } });
  back("/admin/settings", "Saved");
}

export async function saveAi(fd: FormData) {
  const v = await mustCan("settings.manage");
  const s = await loadSettings();
  const ref = (k: string) => { const x = String(fd.get(k) ?? "").trim(); return /^[\w.-]+\/[\w.-]+(:[a-f0-9]{64})?$/.test(x) ? x : ""; };
  const ai = { enabled: fd.get("enabled") === "on", monthlyBudgetUsd: Math.max(0, Number(fd.get("monthlyBudgetUsd")) || 0), costPerSecondUsd: Math.max(0, Number(fd.get("costPerSecondUsd")) || s.ai.costPerSecondUsd), models: { text: ref("text"), fast: ref("fast"), vision: ref("vision"), embed: ref("embed") } };
  await setSetting("ai", ai);
  await audit({ actorId: v.user.id, action: "settings.ai", entityType: "settings", entityId: "ai", before: s.ai, after: ai });
  back("/admin/ai", "Saved");
}

export async function reindexSearch() {
  const v = await mustCan("settings.manage");
  const { enqueue } = await import("@/lib/queue");
  await enqueue("search.reindex", {}, { jobId: `reindex-${Date.now()}` });
  await audit({ actorId: v.user.id, action: "search.reindex", entityType: "settings", entityId: "search" });
  back("/admin/ai", "Search index rebuild queued");
}

export async function importGeo(fd: FormData) {
  const v = await mustCan("settings.manage");
  const kind = String(fd.get("kind")) as "areas" | "mdas" | "sectors";
  if (!["areas", "mdas", "sectors"].includes(kind)) throw new Error("Bad kind");
  const f = fd.get("file") as File | null;
  const text = f && f.size ? await f.text() : String(fd.get("paste") ?? "");
  if (f && f.size > 5 * 1024 * 1024) back("/admin/geography", "CSV too large (5 MB max)");
  const r = await importCsv(kind, text, { level: Number(fd.get("level") ?? 0) });
  await audit({ actorId: v.user.id, action: `geography.import_${kind}`, meta: { inserted: r.inserted, errors: r.errors.slice(0, 20) } });
  back("/admin/geography", `${r.inserted} ${kind} imported${r.errors.length ? `; ${r.errors.length} errors: ${r.errors.slice(0, 3).join(" | ")}` : ""}`);
}

export async function saveMda(fd: FormData) {
  const v = await mustCan("settings.manage");
  const id = String(fd.get("id") ?? "");
  const vals = { code: String(fd.get("code")).trim(), name: String(fd.get("name")).trim(), shortName: String(fd.get("shortName") ?? "") || null, kind: String(fd.get("kind") ?? "ministry"), sectorId: String(fd.get("sectorId") ?? "") || null };
  if (!vals.code || !vals.name) back("/admin/geography", "Code and name are required");
  if (id) await db.update(schema.mdas).set(vals).where(eq(schema.mdas.id, id));
  else await db.insert(schema.mdas).values(vals);
  await audit({ actorId: v.user.id, action: id ? "mda.update" : "mda.create", entityType: "mda", entityId: id || vals.code, after: vals });
  back("/admin/geography", "MDA saved");
}

export async function saveFiscalYear(fd: FormData) {
  const v = await mustCan("settings.manage");
  const vals = { label: String(fd.get("label")).trim(), start: String(fd.get("start")), end: String(fd.get("end")), current: fd.get("current") === "on", published: fd.get("published") === "on" };
  if (!vals.label || !vals.start || !vals.end) back("/admin/geography", "Label, start and end are required");
  await upsertFiscalYear(vals);
  await audit({ actorId: v.user.id, action: "fiscal_year.save", entityType: "fiscal_year", entityId: vals.label, after: vals });
  back("/admin/geography", "Fiscal year saved");
}

export async function saveUser(fd: FormData) {
  const v = await mustCan("users.manage");
  const id = String(fd.get("id") ?? "");
  const role = String(fd.get("role")) as Role;
  if (!ROLES.includes(role)) throw new Error("Bad role");
  const vals = { displayName: String(fd.get("displayName") ?? "").trim(), email: String(fd.get("email") ?? "").trim() || null, role, mdaId: String(fd.get("mdaId") ?? "") || null, areaId: String(fd.get("areaId") ?? "") || null, active: fd.get("active") === "on" || !id };
  if (role === "mda_officer" && !vals.mdaId) back("/admin/users", "An MDA officer needs an MDA");
  if (role === "lga_officer" && !vals.areaId) back("/admin/users", "An area officer needs an area");
  const pw = String(fd.get("password") ?? "");
  if (pw && pw.length < 10) back("/admin/users", "Passwords need at least 10 characters");
  if (id) {
    if (id === v.user.id && (role !== "super_admin" || !vals.active)) back("/admin/users", "You cannot demote or deactivate yourself");
    const [before] = await db.select().from(schema.users).where(eq(schema.users.id, id));
    await db.update(schema.users).set({ ...vals, ...(pw ? { passwordHash: await hashPassword(pw) } : {}) }).where(eq(schema.users.id, id));
    if (!vals.active || pw) await db.delete(schema.sessions).where(eq(schema.sessions.userId, id));
    await audit({ actorId: v.user.id, action: "user.update", entityType: "user", entityId: id, before: { role: before?.role, mdaId: before?.mdaId, areaId: before?.areaId, active: before?.active }, after: { ...vals, passwordChanged: !!pw } });
  } else {
    const username = String(fd.get("username") ?? "").trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(username) || !pw) back("/admin/users", "Username (3-40 characters) and password are required");
    const [u] = await db.insert(schema.users).values({ ...vals, username, displayName: vals.displayName || username, passwordHash: await hashPassword(pw) }).returning();
    await audit({ actorId: v.user.id, action: "user.create", entityType: "user", entityId: u.id, after: { username, ...vals } });
  }
  back("/admin/users", "User saved");
}
