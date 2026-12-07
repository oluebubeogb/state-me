"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { createSession, destroySession, verifyPassword, clientIp, hashIp } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { audit } from "@/lib/audit";

export async function login(_: unknown, fd: FormData) {
  const username = String(fd.get("username") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const ip = hashIp(await clientIp());
  if (!(await rateLimit(`login:${ip}`, 20, 900))) return { error: "Too many attempts. Wait 15 minutes." };
  const [u] = await db.select().from(schema.users).where(eq(schema.users.username, username));
  if (!u || !u.active || !(await verifyPassword(u.passwordHash, password))) {
    await audit({ action: "auth.login_failed", entityType: "user", entityId: u?.id, meta: { username }, ip });
    return { error: "Wrong username or password." };
  }
  await createSession(u.id);
  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, u.id));
  await audit({ actorId: u.id, action: "auth.login", entityType: "user", entityId: u.id, ip });
  const next = String(fd.get("next") ?? "");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
