/**
 * First-run admin from the environment (ADMIN_USERNAME / ADMIN_PASSWORD). Creates the user as a super admin
 * only if it does not exist yet; an existing account is never changed. A generated password is written to the
 * credentials file (mode 600) and never printed.
 */
import { appendFile, chmod } from "fs/promises";
import { randomBytes } from "crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { hashPassword } from "./auth";
import { audit } from "./audit";

export async function ensureEnvAdmin(opts: { username?: string; password?: string; displayName?: string; credentialsFile?: string }): Promise<{ status: "skipped" | "exists" | "created"; generated?: boolean; error?: string }> {
  const username = (opts.username ?? "").trim().toLowerCase();
  if (!username) return { status: "skipped" };
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) return { status: "skipped", error: "ADMIN_USERNAME must be 3-40 letters, digits, dots, dashes or underscores." };
  const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.username, username));
  if (existing) return { status: "exists" };
  const generated = !opts.password;
  const password = opts.password || randomBytes(12).toString("base64url");
  if (password.length < 10) return { status: "skipped", error: "ADMIN_PASSWORD must be at least 10 characters." };
  const [u] = await db.insert(schema.users).values({ username, displayName: opts.displayName || "System Administrator", role: "super_admin", passwordHash: await hashPassword(password) }).returning();
  await audit({ action: "user.create_admin", entityType: "user", entityId: u.id, meta: { via: "bootstrap" } });
  if (generated && opts.credentialsFile) {
    await appendFile(opts.credentialsFile, `\n[${new Date().toISOString()}] super admin from ADMIN_USERNAME\nusername: ${username}\npassword: ${password}\n`, { mode: 0o600 });
    await chmod(opts.credentialsFile, 0o600).catch(() => {});
  }
  return { status: "created", generated };
}
