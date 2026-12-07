import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getObject } from "@/lib/storage";

export const dynamic = "force-dynamic";
/** Public download: only files flagged public. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [f] = await db.select().from(schema.sourceFiles).where(and(eq(schema.sourceFiles.id, id), eq(schema.sourceFiles.visibility, "public")));
  if (!f) return new Response("Not found", { status: 404 });
  const o = await getObject(f.key);
  if (!o) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(o.body), { headers: { "Content-Type": f.contentType, "Content-Disposition": `attachment; filename="${f.filename.replace(/"/g, "")}"` } });
}
