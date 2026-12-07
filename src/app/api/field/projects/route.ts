import { getViewer } from "@/lib/auth";
import { projectRows } from "@/lib/explore";
import { loadLookups } from "@/lib/lookups";
import { can, scopeOf } from "@/lib/rbac";

export const dynamic = "force-dynamic";
export async function GET() {
  const v = await getViewer();
  if (!v || !can(v.actor, "visit.create")) return Response.json({ error: "Sign in" }, { status: 401 });
  const lk = await loadLookups();
  const sc = scopeOf(v.actor);
  const ps = (await projectRows({ publicOnly: false })).filter((p) => (!sc.mdaId || p.mda === sc.mdaId) && (!sc.areaPath || (p.areaPath ?? "").startsWith(sc.areaPath)));
  return Response.json({ projects: ps.sort((a, b) => a.code.localeCompare(b.code)).map((p) => ({ id: p.id, code: p.code, title: p.title, lat: p.lat, lng: p.lng, area: p.areaId ? lk.byId.get(p.areaId)?.name ?? null : null, progress: p.physicalProgress })) });
}
