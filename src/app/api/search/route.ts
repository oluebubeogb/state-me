import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { runSearch } from "@/lib/search/service";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

/** GET /api/search?q=&type=&mode=public|internal&answer=1. Internal mode needs a signed-in user; otherwise public only. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const v = await getViewer();
  const mode = u.searchParams.get("mode") === "internal" && v ? "internal" : "public";
  if (!v && !(await rateLimit(`search:${req.headers.get("x-forwarded-for")?.split(",")[0] ?? "anon"}`, 60, 60))) return NextResponse.json({ error: "Too many searches" }, { status: 429 });
  const q = u.searchParams.get("q") ?? "";
  try {
    const r = await runSearch({ q, mode, actor: v?.actor ?? null, group: u.searchParams.get("type") ?? "all", answer: u.searchParams.get("answer") === "1" });
    const { hits: _h, ...data } = r; void _h;
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[search] failed", e);
    // Never break the overlay: return an empty, well-formed result with an error flag.
    return NextResponse.json({ query: q, groups: [], photos: [], error: "search_unavailable" }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }
}
