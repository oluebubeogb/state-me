import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getObject } from "@/lib/storage";
import { getViewer } from "@/lib/auth";
import { canDownloadSource } from "@/lib/ingest/pipeline";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";
/** Staff download of a source file (private files: authorised roles in scope only). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [f] = await db.select().from(schema.sourceFiles).where(eq(schema.sourceFiles.id, id));
  const v = await getViewer();
  if (!f || !canDownloadSource(f, v?.actor ?? null)) return new Response("Not found", { status: 404 });
  const o = await getObject(f.key);
  if (!o) return new Response("Not found", { status: 404 });
  if (f.visibility === "private") await audit({ actorId: v?.user.id, action: "source_file.download", entityType: "source_file", entityId: id });
  return new Response(new Uint8Array(o.body), { headers: { "Content-Type": f.contentType, "Content-Disposition": `inline; filename="${f.filename.replace(/"/g, "")}"` } });
}
