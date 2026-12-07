import { dataset, isDataset } from "@/lib/open-data";
import { toCsv } from "@/lib/csv";
import { rowsToXlsx } from "@/lib/exports";

export const dynamic = "force-dynamic";
/** Public downloads: published data only, no personal data, no login. */
export async function GET(req: Request, { params }: { params: Promise<{ dataset: string }> }) {
  const { dataset: key } = await params;
  if (!isDataset(key)) return new Response("Not found", { status: 404 });
  const fmt = new URL(req.url).searchParams.get("format") ?? "csv";
  const d = await dataset(key);
  if (fmt === "json") return Response.json({ dataset: key, columns: d.header, rows: d.rows.map((r) => Object.fromEntries(d.header.map((h, i) => [h, r[i]]))) });
  if (fmt === "xlsx") return new Response(new Uint8Array(await rowsToXlsx(key, d.header, d.rows)), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${key}.xlsx"` } });
  return new Response(toCsv([d.header, ...d.rows.map((r) => r.map((x) => (x == null ? "" : String(x))))]), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${key}.csv"` } });
}
