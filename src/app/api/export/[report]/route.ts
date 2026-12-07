import { getViewer } from "@/lib/auth";
import { buildReport, renderPdf, renderXlsx, REPORTS, type ReportKey } from "@/lib/exports";
import { parseFilters } from "@/lib/drill";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";
/** Signed-in users get scoped internal data; anonymous users get published data only. */
export async function GET(req: Request, { params }: { params: Promise<{ report: string }> }) {
  const { report } = await params;
  if (!(report in REPORTS)) return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  const v = await getViewer();
  const t = await buildReport(report as ReportKey, parseFilters(url.searchParams), v?.actor ?? null);
  const fmt = url.searchParams.get("format") === "xlsx" ? "xlsx" : "pdf";
  const body = fmt === "pdf" ? await renderPdf(t) : await renderXlsx(t);
  if (v) await audit({ actorId: v.user.id, action: "report.export", entityType: "report", entityId: report, meta: { format: fmt } });
  return new Response(new Uint8Array(body), { headers: { "Content-Type": fmt === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${report}.${fmt}"` } });
}
