import { eq, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { getObject } from "@/lib/storage";
import { getViewer } from "@/lib/auth";
import { can, inScope } from "@/lib/rbac";
import { isMediaPublic } from "@/lib/media-access";

export const dynamic = "force-dynamic";
/**
 * Media access.
 *  - Anyone: only the metadata-free copies (publicKey / thumbKey) of APPROVED photos whose owner is published
 *    (verified visit of a published project, approved citizen report, published story). Originals never.
 *  - Staff with data.read in scope: everything, including originals with EXIF for verification.
 * Anything else is a 404 so private keys can't be probed.
 */
export async function GET(_: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join("/");
  const [m] = await db.select().from(schema.media).where(or(eq(schema.media.key, key), eq(schema.media.thumbKey, key), eq(schema.media.publicKey, key)));
  if (!m) return notFound();
  const v = await getViewer();
  let staff = false;
  if (v && can(v.actor, "data.read")) {
    if (m.ownerType === "site_visit") {
      const [r] = await db.select({ mdaId: schema.projects.mdaId }).from(schema.siteVisits).innerJoin(schema.projects, eq(schema.projects.id, schema.siteVisits.projectId)).where(eq(schema.siteVisits.id, m.ownerId));
      staff = !r || inScope(v.actor, { mdaId: r.mdaId }) || v.actor.role === "field_officer" || v.actor.role === "lga_officer";
    } else staff = true;
  }
  const isCopy = key === m.publicKey || key === m.thumbKey;
  const ok = staff || (isCopy && (await isMediaPublic(m)));
  if (!ok) return notFound();
  const o = await getObject(key);
  if (!o) return notFound();
  return new Response(new Uint8Array(o.body), { headers: { "Content-Type": o.contentType, "Cache-Control": staff ? "private, max-age=3600" : "public, max-age=600", "X-Content-Type-Options": "nosniff" } });
}
const notFound = () => new Response("Not found", { status: 404 });
