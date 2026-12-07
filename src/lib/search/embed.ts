/** Optional embeddings via Replicate (model set in Admin -> AI). No model or no token = keyword search only. */
import { aiStatus, runModel } from "../ai/replicate";
import { EMBED_DIM } from "@/db/schema";

export async function embedAvailable() {
  const st = await aiStatus();
  return st.available && !!st.models.embed;
}

function pick(o: unknown): number[] | null {
  if (Array.isArray(o) && o.length && typeof o[0] === "number") return o as number[];
  if (Array.isArray(o) && o.length && Array.isArray(o[0])) return pick(o[0]);
  if (o && typeof o === "object") { const r = o as Record<string, unknown>; return pick(r.embedding ?? r.embeddings ?? r.vectors ?? r.output); }
  return null;
}

export async function embedText(text: string, ref: { entityType?: string; entityId?: string } = {}): Promise<number[] | null> {
  if (!(await embedAvailable())) return null;
  const r = await runModel("search.embed", "embed", { text: text.slice(0, 2000), texts: JSON.stringify([text.slice(0, 2000)]), input: text.slice(0, 2000) }, ref);
  if (!r.ok) return null;
  const v = pick(r.output);
  return v && v.length === EMBED_DIM ? v : null;
}
