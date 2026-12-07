/**
 * `npm run admin:create -- <username> [display name]`
 * Creates (or resets) a super admin. The password comes from ADMIN_PASSWORD or is generated, and is written
 * only to ADMIN_CREDENTIALS_FILE (default .local-admin.txt, mode 600); it is never printed.
 */
import { appendFile, chmod } from "fs/promises";
import { randomBytes } from "crypto";
import { eq } from "drizzle-orm";
import { db, pg, schema } from "@/db";
import { hashPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";

const username = (process.argv[2] ?? "admin").trim().toLowerCase();
if (!/^[a-z0-9._-]{3,40}$/.test(username)) { console.error("Username must be 3-40 letters, digits, dots, dashes or underscores."); process.exit(1); }
const password = process.env.ADMIN_PASSWORD || randomBytes(12).toString("base64url");
if (password.length < 10) { console.error("ADMIN_PASSWORD must be at least 10 characters."); process.exit(1); }
const displayName = process.argv.slice(3).join(" ") || username;
const passwordHash = await hashPassword(password);
const [existing] = await db.select().from(schema.users).where(eq(schema.users.username, username));
let id: string;
if (existing) { await db.update(schema.users).set({ role: "super_admin", passwordHash, active: true }).where(eq(schema.users.id, existing.id)); id = existing.id; }
else { const [u] = await db.insert(schema.users).values({ username, displayName, role: "super_admin", passwordHash }).returning(); id = u.id; }
await db.delete(schema.sessions).where(eq(schema.sessions.userId, id));
await audit({ action: existing ? "user.reset_admin" : "user.create_admin", entityType: "user", entityId: id, meta: { via: "cli" } });
const file = process.env.ADMIN_CREDENTIALS_FILE || ".local-admin.txt";
await appendFile(file, `\n[${new Date().toISOString()}] super admin\nusername: ${username}\npassword: ${password}\n`, { mode: 0o600 });
await chmod(file, 0o600);
console.log(`Super admin "${username}" ${existing ? "reset" : "created"}. Credentials written to ${file}`);
await pg.end();
