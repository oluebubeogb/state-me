import { getViewer } from "@/lib/auth";
import { saveVisit } from "@/lib/projects";

export const dynamic = "force-dynamic";
/** Offline queue upload: idempotent on clientId. */
export async function POST(req: Request) {
  const v = await getViewer();
  if (!v) return Response.json({ error: "Sign in again to sync" }, { status: 401 });
  try {
    const fd = await req.formData();
    const meta = JSON.parse(String(fd.get("meta") ?? "{}"));
    const photos = [];
    for (let i = 0; i < (meta.photos?.length ?? 0); i++) {
      const f = fd.get(`photo${i}`) as File | null;
      if (f) photos.push({ name: f.name, type: f.type || meta.photos[i].type, data: Buffer.from(await f.arrayBuffer()), lat: meta.photos[i].lat, lng: meta.photos[i].lng, takenAt: meta.photos[i].takenAt });
    }
    const r = await saveVisit(v.actor, { ...meta, photos });
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
