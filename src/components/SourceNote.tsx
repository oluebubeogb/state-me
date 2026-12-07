import Link from "next/link";
import { getViewer } from "@/lib/auth";
import { sourceLink } from "@/lib/ingest/pipeline";

/** "Source: file.pdf, page 3" for people allowed to see it; "Source: internal document" otherwise. */
export default async function SourceNote({ fileId, sourceRef, publicView = false }: { fileId: string | null | undefined; sourceRef?: string | null; publicView?: boolean }) {
  if (!fileId) return null;
  const v = publicView ? null : await getViewer();
  const l = await sourceLink(fileId, sourceRef, v?.actor ?? null);
  if (!l) return null;
  if (!l.visible) return <p className="text-xs muted">Source: internal document</p>;
  const ref = l.ref ? ` (${l.ref.replace("sheet:", "sheet ").replace("row:", "row ").replace("page:", "page ")})` : "";
  return <p className="text-xs muted">Source: <Link href={l.href!}>{l.label}</Link>{ref}</p>;
}
