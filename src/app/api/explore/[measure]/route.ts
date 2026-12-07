import { explore, isMeasure } from "@/lib/explore";
import { parseFilters, type By } from "@/lib/drill";
import { loadSettings } from "@/lib/settings";
import { loadLookups } from "@/lib/lookups";
import { getViewer } from "@/lib/auth";
import { toCsv } from "@/lib/csv";

export const dynamic = "force-dynamic";
/** CSV/JSON of any breakdown. Public (published data only) unless signed in and public!=1. */
export async function GET(req: Request, { params }: { params: Promise<{ measure: string }> }) {
  const m = (await params).measure;
  if (!isMeasure(m)) return new Response("Unknown measure", { status: 404 });
  const url = new URL(req.url);
  const v = url.searchParams.get("public") === "1" ? null : await getViewer();
  const b = await explore(m, parseFilters(url.searchParams), await loadSettings(), await loadLookups(), v ? { publicOnly: false, base: "internal", actor: v.actor } : { publicOnly: true, base: "public" }, (url.searchParams.get("by") || undefined) as By | undefined);
  if (url.searchParams.get("format") === "json") return Response.json(b);
  const csv = toCsv([[b.by, b.measure.label, "count"], ...b.groups.map((g) => [g.label, g.value, g.count]), ["TOTAL", b.total, b.count]]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${m}-by-${b.by}.csv"` } });
}
