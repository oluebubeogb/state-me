import sharp from "sharp";
import { loadSettings } from "@/lib/settings";
import { getObject } from "@/lib/storage";
import { fallbackLogoSvg } from "@/lib/brand-image";

export const dynamic = "force-dynamic";
/** PWA / favicon icons rendered from the configured logo on a white tile. */
export async function GET(_: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = Math.max(16, Math.min(1024, Number((await params).size) || 192));
  const s = await loadSettings();
  const o = s.profile.logoKey ? await getObject(s.profile.logoKey) : null;
  const src = o?.body ?? Buffer.from(fallbackLogoSvg(s.profile));
  const inner = Math.round(size * 0.8);
  const logo = await sharp(src, { density: 300 }).resize(inner, inner, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } }).png().toBuffer();
  const png = await sharp({ create: { width: size, height: size, channels: 4, background: "#ffffff" } }).composite([{ input: logo, gravity: "center" }]).png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300" } });
}
