import type { MetadataRoute } from "next";
import { loadSettings } from "@/lib/settings";
import { buildManifest } from "@/lib/profile";

export const dynamic = "force-dynamic";
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  return buildManifest((await loadSettings()).profile);
}
