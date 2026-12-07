"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getViewer, mustCan } from "@/lib/auth";
import { addStoryPhotos, draftStory, isStoryKind, saveStory, type DraftFrom } from "@/lib/stories";
import { draftSummary, SUMMARY_PAGES, type SummaryPage } from "@/lib/summaries";
import type { StoryQuote } from "@/db/schema";

const back = (u: string, k: "err" | "msg", m: string) => `${u}${u.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(m)}`;
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const ids = (fd: FormData, k: string) => fd.getAll(k).map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x));

export async function saveStoryAction(fd: FormData) {
  const v = await mustCan("content.edit");
  const id = str(fd, "id") || null;
  const kind = str(fd, "kind");
  const quotes: StoryQuote[] = [0, 1, 2].map((i) => ({ text: str(fd, `q${i}`), by: str(fd, `qby${i}`), role: str(fd, `qrole${i}`) || undefined })).filter((q) => q.text);
  let row;
  try {
    row = await saveStory(v.actor, id, {
      kind: isStoryKind(kind) ? kind : "impact", title: str(fd, "title"), dek: str(fd, "dek"), body: str(fd, "body").replace(/\r\n/g, "\n"), byline: str(fd, "byline") || null, featured: fd.get("featured") === "on", quotes,
      projectId: str(fd, "projectId") || null, mdaId: str(fd, "mdaId") || null, areaId: str(fd, "areaId") || null,
      links: { projects: ids(fd, "linkProject"), mdas: ids(fd, "linkMda"), areas: ids(fd, "linkArea"), indicators: ids(fd, "linkIndicator") },
      heroMediaId: str(fd, "heroMediaId") || null, beforeMediaId: str(fd, "beforeMediaId") || null, afterMediaId: str(fd, "afterMediaId") || null,
    });
  } catch (e) { redirect(back(id ? `/newsroom/${id}` : "/newsroom/new", "err", (e as Error).message)); }
  const files = fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length) {
    try { await addStoryPhotos(v.actor, row.id, await Promise.all(files.map(async (f) => ({ name: f.name, type: f.type, data: Buffer.from(await f.arrayBuffer()) }))), (str(fd, "photoRole") as "gallery") || "gallery"); }
    catch (e) { redirect(back(`/newsroom/${row.id}`, "err", (e as Error).message)); }
  }
  revalidatePath("/newsroom"); revalidatePath("/stories");
  redirect(back(`/newsroom/${row.id}`, "msg", "Saved"));
}

export async function draftStoryAction(fd: FormData) {
  const v = await mustCan("content.edit");
  const type = str(fd, "fromType") as DraftFrom["type"], id = str(fd, "fromId");
  const ret = str(fd, "back") || "/newsroom";
  if (!["site_visit", "source_file", "citizen_report", "project"].includes(type) || !id) redirect(back(ret, "err", "Pick a record to draft from"));
  let row;
  try { row = await draftStory(v.actor, { type, id }); } catch (e) { redirect(back(ret, "err", (e as Error).message)); }
  redirect(back(`/newsroom/${row.id}`, "msg", row.source === "ai" ? "Draft written with AI from the record. Check every sentence before submitting." : "Draft created from the record. Edit it before submitting."));
}

export async function draftSummaryAction(fd: FormData) {
  const v = await getViewer();
  if (!v) throw new Error("Sign in first");
  const page = str(fd, "page") as SummaryPage, id = str(fd, "id"), ret = str(fd, "back") || "/dashboard";
  if (!SUMMARY_PAGES.includes(page)) throw new Error("Bad page");
  try { await draftSummary(v.actor, page, id); } catch (e) { redirect(back(ret, "err", (e as Error).message)); }
  revalidatePath(ret);
  redirect(back(ret, "msg", "Summary drafted. Review and publish it to show it publicly."));
}

/** Admin: set a state hero image (upload, or pick an approved public photo). */
export async function setHeroAction(fd: FormData) {
  const v = await mustCan("settings.manage");
  const { setHero } = await import("@/lib/imagery");
  const { putObject } = await import("@/lib/storage");
  const { enqueue } = await import("@/lib/queue");
  const { db, schema } = await import("@/db");
  const { audit } = await import("@/lib/audit");
  const { randomUUID } = await import("crypto");
  const slot = str(fd, "slot") as "home" | "open_data" | "stories";
  if (!["home", "open_data", "stories"].includes(slot)) throw new Error("Bad slot");
  const caption = str(fd, "caption") || undefined;
  const file = fd.get("file");
  let mediaId = str(fd, "mediaId") || null;
  if (fd.get("clear") === "1") mediaId = null;
  else if (file instanceof File && file.size > 0) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) redirect(back("/admin/settings", "err", "Hero images must be JPEG, PNG or WebP"));
    const key = `site/${slot}-${randomUUID()}.${file.type.split("/")[1]}`;
    await putObject(key, Buffer.from(await file.arrayBuffer()), file.type);
    const [m] = await db.insert(schema.media).values({ ownerType: "site_banner", ownerId: randomUUID(), key, contentType: file.type, filename: file.name.slice(0, 120), size: file.size, caption: caption ?? null, approved: true, uploadedBy: v.user.id }).returning();
    await enqueue("media.process", { mediaId: m.id });
    mediaId = m.id;
  }
  await setHero(slot, mediaId, caption);
  await audit({ actorId: v.user.id, action: "settings.hero", entityType: "settings", meta: { slot, mediaId } });
  revalidatePath("/");
  redirect(back("/admin/settings", "msg", "Hero image saved"));
}
