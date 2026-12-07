"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { mustCan } from "@/lib/auth";
import { approveItem, confirmMapping, rejectItem, setSourceVisibility, uploadSource } from "@/lib/ingest/pipeline";
import { FIELDS, type TableTarget } from "@/lib/ingest/targets";
import { enqueue } from "@/lib/queue";

export async function uploadAction(fd: FormData) {
  const v = await mustCan("ingest.upload");
  const file = fd.get("file") as File | null;
  if (!file || !file.size) throw new Error("Choose a file.");
  const row = await uploadSource(v.actor, {
    filename: file.name, body: Buffer.from(await file.arrayBuffer()), visibility: fd.get("visibility") === "public" ? "public" : "private",
    mdaId: String(fd.get("mdaId") ?? "") || null, areaId: String(fd.get("areaId") ?? "") || null, fiscalYearId: String(fd.get("fiscalYearId") ?? "") || null, intent: String(fd.get("intent") ?? "auto"),
  });
  redirect(`/ingest/${row.id}`);
}

export async function mappingAction(fd: FormData) {
  const v = await mustCan("ingest.review");
  const id = String(fd.get("id")), target = String(fd.get("target")) as TableTarget;
  const mapping: Record<string, string> = {};
  for (const f of FIELDS[target]) { const h = String(fd.get(`map_${f.key}`) ?? ""); if (h) mapping[f.key] = h; }
  await confirmMapping(v.actor, id, target, mapping, String(fd.get("sheet") ?? "") || undefined);
  redirect(`/ingest/${id}#review`);
}

export async function retargetAction(fd: FormData) {
  await mustCan("ingest.review");
  redirect(`/ingest/${String(fd.get("id"))}?target=${String(fd.get("target"))}`);
}

export async function approveItemAction(fd: FormData) {
  const v = await mustCan("ingest.review");
  const edited: Record<string, unknown> = {};
  for (const [k, val] of fd.entries()) if (k.startsWith("f_")) edited[k.slice(2)] = typeof val === "string" ? val : "";
  const id = String(fd.get("itemId"));
  const back = String(fd.get("back"));
  try { await approveItem(v.actor, id, edited); } catch (e) { redirect(`${back}?err=${encodeURIComponent((e as Error).message)}#review`); }
  revalidatePath(back);
  redirect(`${back}#review`);
}

export async function rejectItemAction(fd: FormData) {
  const v = await mustCan("ingest.review");
  await rejectItem(v.actor, String(fd.get("itemId")));
  redirect(`${String(fd.get("back"))}#review`);
}

export async function visibilityAction(fd: FormData) {
  const v = await mustCan("ingest.upload");
  const id = String(fd.get("id"));
  await setSourceVisibility(v.actor, id, fd.get("visibility") === "public" ? "public" : "private");
  redirect(String(fd.get("back") ?? `/ingest/${id}`));
}

export async function reprocessAction(fd: FormData) {
  await mustCan("ingest.upload");
  const id = String(fd.get("id"));
  await enqueue("ingest.extract", { sourceFileId: id });
  redirect(`/ingest/${id}`);
}
