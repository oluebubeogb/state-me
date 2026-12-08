import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getViewer } from "@/lib/auth";
import { can, inScope } from "@/lib/rbac";
import { reportPdf } from "@/lib/me-report-pdf";
import { getOffice } from "@/lib/office";

export const dynamic = "force-dynamic";
/** Published reports for everyone; drafts only for signed-in staff within scope. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const [r] = await db.select().from(schema.meReports).where(eq(schema.meReports.slug, slug));
  if (!r || r.lifecycle === "trashed") return new Response("Not found", { status: 404 });
  if (r.lifecycle !== "published") {
    const v = await getViewer();
    if (!v || !can(v.actor, "data.read") || !inScope(v.actor, { mdaId: r.mdaId })) return new Response("Not found", { status: 404 });
  }
  const [mda] = r.mdaId ? await db.select().from(schema.mdas).where(eq(schema.mdas.id, r.mdaId)) : [];
  const office = await getOffice();
  const { body, filename } = await reportPdf(r, { mdaName: mda?.name, officeName: office.enabled ? office.name : null });
  return new Response(new Uint8Array(body), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${filename.replace(/[^\w.-]+/g, "-")}"`, "Cache-Control": r.lifecycle === "published" ? "public, max-age=300" : "private, no-store" } });
}
