import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createHash, createHmac, randomBytes } from "crypto";
import { hash, verify } from "@node-rs/argon2";
import { and, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import type { User } from "@/db/schema";
import { can, type Actor, type Permission } from "./rbac";

export const COOKIE = "sme_session";
const DAYS = 14;

export const hashPassword = (pw: string) => hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
export const verifyPassword = (h: string | null, pw: string) => (h ? verify(h, pw).catch(() => false) : Promise.resolve(false));
const sha = (t: string) => createHash("sha256").update(t).digest("hex");

export function authSecret() {
  return process.env.SESSION_SECRET || process.env.AUTH_SECRET || sha(`state-me:${process.env.DATABASE_URL ?? ""}`);
}
/** Keyed hash for citizen IPs (rate limiting / spam) so raw IPs are never stored. */
export const hashIp = (ip: string) => createHmac("sha256", authSecret()).update(ip).digest("hex").slice(0, 32);

async function secureCookies() {
  const forced = (process.env.COOKIE_SECURE ?? "").toLowerCase();
  if (forced === "true" || forced === "1") return true;
  if (forced === "false" || forced === "0") return false;
  // Behind Coolify/Traefik the proxy terminates TLS and sets X-Forwarded-Proto; APP_URL=https://... also forces it.
  if ((process.env.APP_URL ?? "").startsWith("https://")) return true;
  const h = await headers();
  return (h.get("x-forwarded-proto") ?? "").split(",")[0].trim() === "https";
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + DAYS * 86_400_000);
  await db.insert(schema.sessions).values({ id: sha(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", expires: expiresAt, secure: await secureCookies() });
}

export async function destroySession() {
  const jar = await cookies();
  const t = jar.get(COOKIE)?.value;
  if (t) await db.delete(schema.sessions).where(eq(schema.sessions.id, sha(t)));
  jar.delete(COOKIE);
}

export interface Viewer { user: User; actor: Actor }

export async function actorFor(u: User): Promise<Actor> {
  let areaPath: string | null = null;
  if (u.areaId) {
    const [a] = await db.select({ path: schema.areas.path }).from(schema.areas).where(eq(schema.areas.id, u.areaId));
    areaPath = a?.path ?? null;
  }
  return { id: u.id, role: u.role, mdaId: u.mdaId, areaId: u.areaId, areaPath };
}

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const [row] = await db.select({ user: schema.users }).from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, sha(t)), gt(schema.sessions.expiresAt, new Date())));
  if (!row || !row.user.active) return null;
  return { user: row.user, actor: await actorFor(row.user) };
});

/** For pages: sign-in required, optionally a permission. */
export async function requireViewer(perm: Permission = "data.read"): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect("/login");
  if (!can(v.actor, perm)) redirect("/dashboard?denied=1");
  return v;
}

/** For server actions: throws instead of redirecting. */
export async function mustCan(perm: Permission): Promise<Viewer> {
  const v = await getViewer();
  if (!v || !can(v.actor, perm)) throw new Error("Not allowed");
  return v;
}

export async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
}
