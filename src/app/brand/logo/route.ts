import { loadSettings } from "@/lib/settings";
import { getObject } from "@/lib/storage";
import { fallbackLogoSvg } from "@/lib/brand-image";

export const dynamic = "force-dynamic";
export async function GET() {
  const s = await loadSettings();
  const o = s.profile.logoKey ? await getObject(s.profile.logoKey) : null;
  if (o) return new Response(new Uint8Array(o.body), { headers: { "Content-Type": o.contentType, "Cache-Control": "public, max-age=300" } });
  return new Response(fallbackLogoSvg(s.profile), { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=60" } });
}
