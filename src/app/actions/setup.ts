"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { readFile } from "fs/promises";
import path from "path";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadSettings, setSetting } from "@/lib/settings";
import { getViewer, hashPassword, createSession } from "@/lib/auth";
import { applyStateConfig, importCsv, parseStateConfig, upsertFiscalYear } from "@/lib/state-config";
import { putObject } from "@/lib/storage";
import { audit } from "@/lib/audit";
import { BLANK_PROFILE } from "@/lib/profile";

/** First run is open (optionally behind SETUP_TOKEN); afterwards only a super admin may use the wizard. */
async function guard() {
  const s = await loadSettings();
  if (s.setupComplete) {
    const v = await getViewer();
    if (!v || v.actor.role !== "super_admin") throw new Error("Setup is complete. Sign in as a super admin.");
    return v.user.id;
  }
  const tok = process.env.SETUP_TOKEN;
  if (tok && (await cookies()).get("sme_setup")?.value !== tok) throw new Error("Enter the setup token first.");
  return null;
}

export async function setupToken(fd: FormData) {
  (await cookies()).set("sme_setup", String(fd.get("token") ?? ""), { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/setup");
}

export async function setupLoadConfig(fd: FormData) {
  const actor = await guard();
  const file = fd.get("config") as File | null;
  let json: unknown;
  let logo: { body: Buffer; contentType: string } | null = null;
  if (file && file.size) json = JSON.parse(await file.text());
  else {
    const p = path.resolve(/*turbopackIgnore: true*/ process.env.STATE_CONFIG || "config/state.example.json");
    json = JSON.parse(await readFile(p, "utf8"));
    const lp = (json as { profile?: { logo?: string } }).profile?.logo;
    if (lp) { try { const b = await readFile(path.resolve(/*turbopackIgnore: true*/ path.dirname(p), lp)); logo = { body: b, contentType: lp.endsWith(".svg") ? "image/svg+xml" : lp.endsWith(".png") ? "image/png" : lp.endsWith(".webp") ? "image/webp" : "image/jpeg" }; } catch { /* no logo */ } }
  }
  const cfg = parseStateConfig(json);
  const r = await applyStateConfig(cfg, { logo });
  await audit({ actorId: actor, action: "setup.load_config", meta: { name: cfg.profile.name, ...r } });
  redirect("/setup?step=1&loaded=1");
}

export async function setupProfile(fd: FormData) {
  const actor = await guard();
  const s = await loadSettings();
  const g = (k: string) => String(fd.get(k) ?? "").trim();
  const logo = fd.get("logo") as File | null;
  let logoKey = s.profile.logoKey;
  if (logo && logo.size) {
    if (logo.size > 2 * 1024 * 1024 || !/^image\/(png|jpeg|svg\+xml|webp)$/.test(logo.type)) throw new Error("Logo must be PNG, JPEG, WebP or SVG under 2 MB.");
    logoKey = `brand/logo-${Date.now()}.${logo.type.includes("svg") ? "svg" : logo.type.split("/")[1]}`;
    await putObject(logoKey, Buffer.from(await logo.arrayBuffer()), logo.type);
  }
  const hex = (v: string, d: string) => (/^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
  const profile = {
    ...BLANK_PROFILE, ...s.profile,
    name: g("name"), shortName: g("shortName") || g("name"), officialName: g("officialName") || g("name"), country: g("country"), tagline: g("tagline"),
    executiveTitle: g("executiveTitle") || BLANK_PROFILE.executiveTitle, meUnitName: g("meUnitName") || BLANK_PROFILE.meUnitName, meUnitShort: fd.has("meUnitShort") ? g("meUnitShort") : (s.profile.meUnitShort ?? ""), meUnitCompact: fd.has("meUnitCompact") ? g("meUnitCompact") : (s.profile.meUnitCompact ?? ""),
    contactEmail: g("contactEmail"), contactPhone: g("contactPhone"),
    primaryColor: hex(g("primaryColor"), s.profile.primaryColor), accentColor: hex(g("accentColor"), s.profile.accentColor), logoKey,
    currency: { code: g("currencyCode").toUpperCase(), symbol: g("currencySymbol"), locale: g("currencyLocale") || "en", name: g("currencyName") },
    timezone: g("timezone") || "UTC", fiscalYearStartMonth: Math.min(12, Math.max(1, Number(g("fyStart")) || 1)), planTitle: g("planTitle") || BLANK_PROFILE.planTitle,
    mapCenter: { lat: Number(g("mapLat")) || 0, lng: Number(g("mapLng")) || 0, zoom: Number(g("mapZoom")) || 7 },
  };
  if (!profile.name) throw new Error("State name is required.");
  await setSetting("profile", profile);
  await audit({ actorId: actor, action: "settings.profile", entityType: "settings", entityId: "profile", before: s.profile, after: profile });
  redirect(String(fd.get("back") ?? "") || "/setup?step=2");
}

export async function setupGeography(fd: FormData) {
  const actor = await guard();
  const levels = String(fd.get("levels") ?? "").split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((x) => x[0]).map(([key, label, plural]) => ({ key, label: label || key, plural: plural || `${label || key}s` }));
  if (levels.length) await setSetting("areaLevels", levels);
  const out: string[] = [];
  for (let i = 0; i < 4; i++) {
    const f = fd.get(`csv${i}`) as File | null;
    const text = f && f.size ? await f.text() : String(fd.get(`paste${i}`) ?? "");
    if (text.trim()) { const r = await importCsv("areas", text, { level: i }); out.push(`${r.inserted} rows at level ${i + 1}${r.errors.length ? ` (${r.errors.length} errors)` : ""}`); }
  }
  await audit({ actorId: actor, action: "setup.geography", meta: { levels, imported: out } });
  redirect(`/setup?step=3&msg=${encodeURIComponent(out.join("; ") || "Levels saved")}`);
}

export async function setupMdas(fd: FormData) {
  const actor = await guard();
  const out: string[] = [];
  for (const kind of ["sectors", "mdas"] as const) {
    const f = fd.get(`${kind}Csv`) as File | null;
    const text = f && f.size ? await f.text() : String(fd.get(`${kind}Paste`) ?? "");
    if (text.trim()) { const r = await importCsv(kind, text); out.push(`${r.inserted} ${kind}`); }
  }
  const econ = String(fd.get("econ") ?? "").split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((x) => x[0] && x[1]);
  for (const [code, name, kind] of econ) await db.insert(schema.econClasses).values({ code, name, kind: kind || "recurrent" }).onConflictDoUpdate({ target: schema.econClasses.code, set: { name } });
  const cats = String(fd.get("categories") ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  if (cats.length) await setSetting("citizenCategories", cats);
  await audit({ actorId: actor, action: "setup.mdas", meta: { imported: out, econ: econ.length, categories: cats.length } });
  redirect(`/setup?step=4&msg=${encodeURIComponent(out.join("; ") || "Saved")}`);
}

export async function setupFiscalYears(fd: FormData) {
  const actor = await guard();
  const rows = String(fd.get("years") ?? "").split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((x) => x[0] && x[1] && x[2]);
  const current = String(fd.get("current") ?? "");
  for (const [label, start, end, pub] of rows) await upsertFiscalYear({ label, start, end, current: label === current, published: pub === "published" });
  await audit({ actorId: actor, action: "setup.fiscal_years", meta: { rows: rows.length, current } });
  redirect("/setup?step=5");
}

export async function setupFinish(fd: FormData) {
  const actor = await guard();
  const s = await loadSettings();
  if (!s.profile.name) throw new Error("Complete the state profile first.");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.users).where(sql`role = 'super_admin'`);
  let userId = actor;
  if (!n) {
    const username = String(fd.get("username") ?? "").trim().toLowerCase();
    const password = String(fd.get("password") ?? "");
    if (!/^[a-z0-9._-]{3,40}$/.test(username) || password.length < 10) throw new Error("Username (3-40 letters/numbers) and a password of at least 10 characters are required.");
    const [u] = await db.insert(schema.users).values({ username, displayName: String(fd.get("displayName") ?? "") || username, email: String(fd.get("email") ?? "") || null, role: "super_admin", passwordHash: await hashPassword(password) }).returning();
    userId = u.id;
    await createSession(u.id);
  }
  await setSetting("setupComplete", true);
  await audit({ actorId: userId, action: "setup.complete", meta: { state: s.profile.name } });
  redirect("/dashboard");
}
