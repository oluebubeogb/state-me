"use server";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { mustCan } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getOffice, saveOffice, LEADER_GROUPS } from "@/lib/office";
import { formFile, storeImage } from "@/lib/media-upload";
import { putObject } from "@/lib/storage";
import { PERIOD_TYPES, reportSlug, type PeriodType } from "@/lib/me-reports";
import { inScope } from "@/lib/rbac";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const back = (u: string, k: "err" | "msg", m: string) => `${u}${u.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(m)}`;
const pub = () => { revalidatePath("/"); revalidatePath("/about"); revalidatePath("/me-reports"); };

export async function saveOfficeAction(fd: FormData) {
  const v = await mustCan("office.manage");
  const before = await getOffice();
  let headPhotoMediaId = before.headPhotoMediaId;
  try {
    const f = await formFile(fd, "photo");
    if (f) headPhotoMediaId = (await storeImage("office", randomUUID(), f, { caption: str(fd, "headName"), asIs: fd.get("asIs") === "on", uploadedBy: v.user.id })).id;
  } catch (e) { redirect(back("/admin/office", "err", (e as Error).message)); }
  if (fd.get("removePhoto") === "on") headPhotoMediaId = "";
  const after = await saveOffice({
    enabled: fd.get("enabled") === "on", name: str(fd, "name"), headName: str(fd, "headName"), headTitle: str(fd, "headTitle"), reportsTo: str(fd, "reportsTo"),
    mandate: str(fd, "mandate").replace(/\r\n/g, "\n"), about: str(fd, "about").replace(/\r\n/g, "\n"), functions: str(fd, "functions").split(/\r?\n/), email: str(fd, "email"), phone: str(fd, "phone"), address: str(fd, "address"), headPhotoMediaId,
  });
  await audit({ actorId: v.user.id, action: "office.update", entityType: "settings", entityId: "office", before: before as unknown as Record<string, unknown>, after: after as unknown as Record<string, unknown> });
  pub();
  redirect(back("/admin/office", "msg", "Office profile saved"));
}

export async function saveLeaderAction(fd: FormData) {
  const v = await mustCan("office.manage");
  const id = str(fd, "id");
  const grouping = LEADER_GROUPS.some((g) => g.key === str(fd, "grouping")) ? str(fd, "grouping") : "executive";
  const vals = { name: str(fd, "name").slice(0, 160), title: str(fd, "title").slice(0, 200), grouping, bio: str(fd, "bio").slice(0, 1500) || null, sortOrder: Number(str(fd, "sortOrder")) || 0, visible: fd.get("visible") === "on", updatedAt: new Date() };
  if (!vals.name || !vals.title) redirect(back("/admin/office", "err", "Name and title are required"));
  let row;
  if (id) {
    const [b] = await db.select().from(schema.leaders).where(eq(schema.leaders.id, id));
    if (!b) redirect(back("/admin/office", "err", "Not found"));
    [row] = await db.update(schema.leaders).set(vals).where(eq(schema.leaders.id, id)).returning();
    await audit({ actorId: v.user.id, action: "leader.update", entityType: "leader", entityId: id, before: b as unknown as Record<string, unknown>, after: vals });
  } else {
    [row] = await db.insert(schema.leaders).values(vals).returning();
    await audit({ actorId: v.user.id, action: "leader.create", entityType: "leader", entityId: row.id, after: vals });
  }
  try {
    const f = await formFile(fd, "photo");
    if (f) { const m = await storeImage("leader", row.id, f, { caption: row.name, asIs: fd.get("asIs") === "on", uploadedBy: v.user.id }); await db.update(schema.leaders).set({ photoMediaId: m.id }).where(eq(schema.leaders.id, row.id)); }
  } catch (e) { redirect(back("/admin/office", "err", (e as Error).message)); }
  if (fd.get("removePhoto") === "on") await db.update(schema.leaders).set({ photoMediaId: null }).where(eq(schema.leaders.id, row.id));
  pub();
  redirect(back("/admin/office#leaders", "msg", "Saved"));
}

export async function leaderOpAction(fd: FormData) {
  const v = await mustCan("office.manage");
  const id = str(fd, "id"), op = str(fd, "op");
  const [l] = await db.select().from(schema.leaders).where(eq(schema.leaders.id, id));
  if (!l) redirect("/admin/office");
  if (op === "delete") await db.delete(schema.leaders).where(eq(schema.leaders.id, id));
  else if (op === "toggle") await db.update(schema.leaders).set({ visible: !l.visible, updatedAt: new Date() }).where(eq(schema.leaders.id, id));
  else if (op === "up" || op === "down") await db.update(schema.leaders).set({ sortOrder: l.sortOrder + (op === "up" ? -15 : 15), updatedAt: new Date() }).where(eq(schema.leaders.id, id));
  // Renumber so the order stays tidy (10, 20, 30, ...).
  const all = await db.select().from(schema.leaders);
  all.sort((a, b) => a.sortOrder - b.sortOrder || +a.createdAt - +b.createdAt);
  for (const [i, x] of all.entries()) if (x.sortOrder !== (i + 1) * 10) await db.update(schema.leaders).set({ sortOrder: (i + 1) * 10 }).where(eq(schema.leaders.id, x.id));
  await audit({ actorId: v.user.id, action: `leader.${op}`, entityType: "leader", entityId: id });
  pub();
  redirect("/admin/office#leaders");
}

/** Featured headline flag and cover image on a news item. */
export async function featureNewsAction(fd: FormData) {
  const v = await mustCan("office.manage");
  const id = str(fd, "id");
  const ret = str(fd, "back") || `/content/${id}`;
  const [c] = await db.select().from(schema.contentItems).where(eq(schema.contentItems.id, id));
  if (!c) redirect(back(ret, "err", "Not found"));
  const set: Record<string, unknown> = { featured: fd.get("featured") === "on", updatedAt: new Date() };
  try { const f = await formFile(fd, "cover"); if (f) set.coverMediaId = (await storeImage("content_cover", id, f, { caption: c.title, uploadedBy: v.user.id })).id; }
  catch (e) { redirect(back(ret, "err", (e as Error).message)); }
  await db.update(schema.contentItems).set(set as never).where(eq(schema.contentItems.id, id));
  await audit({ actorId: v.user.id, action: "content.feature", entityType: "content_item", entityId: id, before: { featured: c.featured }, after: { featured: set.featured } });
  pub();
  redirect(back(ret, "msg", "Saved"));
}

/** Create or edit a periodic M&E report (drafts and items in review only; publishing goes through the lifecycle). */
export async function saveMeReportAction(fd: FormData) {
  const v = await mustCan("content.edit");
  const id = str(fd, "id");
  const ret = id ? `/publications/${id}` : "/publications/new";
  const periodType = str(fd, "periodType") as PeriodType;
  const year = Number(str(fd, "year"));
  const quarter = periodType === "quarterly" ? Number(str(fd, "quarter")) || null : null;
  const month = periodType === "monthly" ? Number(str(fd, "month")) || null : null;
  if (!PERIOD_TYPES.includes(periodType) || !Number.isInteger(year) || year < 1900 || year > 2999) redirect(back(ret, "err", "Pick a period type and year"));
  if (periodType === "quarterly" && !(quarter && quarter >= 1 && quarter <= 4)) redirect(back(ret, "err", "Pick a quarter"));
  if (periodType === "monthly" && !(month && month >= 1 && month <= 12)) redirect(back(ret, "err", "Pick a month"));
  const highlights = str(fd, "highlights").split(/\r?\n/).map((l) => l.split("|").map((x) => x.trim())).filter((p) => p[0] && p[1]).slice(0, 8).map(([value, label, note]) => ({ value, label, ...(note ? { note } : {}) }));
  let mdaId = str(fd, "mdaId") || null;
  if (v.actor.role === "mda_officer") mdaId = v.actor.mdaId;
  const office = await getOffice();
  const vals = { title: str(fd, "title").slice(0, 200), periodType, year, quarter, month, summary: str(fd, "summary").slice(0, 2000), body: str(fd, "body").replace(/\r\n/g, "\n"), highlights, mdaId, sectorId: str(fd, "sectorId") || null, publisher: str(fd, "publisher") || office.name || null, updatedAt: new Date() };
  if (!vals.title) redirect(back(ret, "err", "Title is required"));
  let row;
  if (id) {
    const [b] = await db.select().from(schema.meReports).where(eq(schema.meReports.id, id));
    if (!b) redirect(back("/publications", "err", "Not found"));
    if (!inScope(v.actor, { mdaId: b.mdaId })) redirect(back("/publications", "err", "Outside your MDA"));
    if (b.lifecycle !== "draft" && b.lifecycle !== "in_review") redirect(back(ret, "err", "Unpublish before editing"));
    [row] = await db.update(schema.meReports).set(vals).where(eq(schema.meReports.id, id)).returning();
    await audit({ actorId: v.user.id, action: "me_report.edit", entityType: "me_report", entityId: id, before: { title: b.title, summary: b.summary }, after: { title: vals.title, summary: vals.summary } });
  } else {
    let slug = reportSlug({ periodType, year, quarter, month });
    const [dup] = await db.select({ id: schema.meReports.id }).from(schema.meReports).where(eq(schema.meReports.slug, slug));
    if (dup) slug = `${slug}-${Date.now().toString(36)}`;
    [row] = await db.insert(schema.meReports).values({ ...vals, slug, authorId: v.user.id }).returning();
    await audit({ actorId: v.user.id, action: "me_report.create", entityType: "me_report", entityId: row.id, after: { title: vals.title, periodType, year, quarter, month } });
  }
  try {
    const cover = await formFile(fd, "cover");
    if (cover) await db.update(schema.meReports).set({ coverMediaId: (await storeImage("me_report", row.id, cover, { caption: row.title, uploadedBy: v.user.id })).id }).where(eq(schema.meReports.id, row.id));
    const pdf = await formFile(fd, "pdf");
    if (pdf) {
      if (pdf.type !== "application/pdf" || pdf.data.subarray(0, 4).toString() !== "%PDF") throw new Error("The report file must be a PDF.");
      const key = `reports/${row.id}/${Date.now()}.pdf`;
      await putObject(key, pdf.data, "application/pdf");
      await db.update(schema.meReports).set({ fileKey: key, fileName: pdf.name.slice(0, 120) }).where(eq(schema.meReports.id, row.id));
    }
    if (fd.get("removePdf") === "on") await db.update(schema.meReports).set({ fileKey: null, fileName: null }).where(eq(schema.meReports.id, row.id));
  } catch (e) { redirect(back(`/publications/${row.id}`, "err", (e as Error).message)); }
  try { const { enqueue } = await import("@/lib/queue"); await enqueue("search.index", { type: "me_report", id: row.id }); } catch { /* reindexed nightly */ }
  revalidatePath("/publications");
  redirect(back(`/publications/${row.id}`, "msg", "Saved"));
}
void and;
