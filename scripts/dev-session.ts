/** Dev helper: print a session cookie value for a user (for curl/screenshot scripts). Never use in production. */
import { createHash, randomBytes } from "crypto";
import { eq } from "drizzle-orm";
import { db, schema, pg } from "@/db";

const username = process.argv[2] ?? "admin";
const [u] = await db.select().from(schema.users).where(eq(schema.users.username, username));
if (!u) { console.error("no such user"); process.exit(1); }
const token = randomBytes(32).toString("base64url");
await db.insert(schema.sessions).values({ id: createHash("sha256").update(token).digest("hex"), userId: u.id, expiresAt: new Date(Date.now() + 86400_000) });
console.log(token);
await pg.end();
