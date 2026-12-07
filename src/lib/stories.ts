/**
 * Stories: impact stories, beneficiary voices, before-and-after and field-visit narratives.
 * They follow the shared lifecycle (draft -> in_review -> published -> archived, trash/restore/purge).
 * Drafts can be generated from a site visit, an uploaded document, a citizen report or a project: rules
 * always produce a draft; Replicate (optional) improves the wording. Generated stories are always drafts
 * and never publish themselves. Numbers in story text are live [[figure]] tokens resolved from the database.
 */
import { randomUUID } from "crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { StoryLinks, StoryQuote, StorySource } from "@/db/schema";
import { canOn, can, type Actor } from "./rbac";
import { audit, diff } from "./audit";
import { putObject } from "./storage";
import { photoUrl, projectPhotos, stageTimeline } from "./media-access";
import { runModel, chatInput, parseJson } from "./ai/replicate";
import { fmtDate } from "./format";
import { loadSettings } from "./settings";

export type Story = typeof schema.stories.$inferSelect;
export const STORY_KINDS = { impact: "Impact story", voice: "Beneficiary voice", before_after: "Before & after", field_visit: "Field visit" } as const;
export type StoryKind = keyof typeof STORY_KINDS;
export const isStoryKind = (k: string): k is StoryKind => k in STORY_KINDS;

export interface StoryInput {
  kind: StoryKind; title: string; dek?: string; body?: string; byline?: string | null; featured?: boolean;
  quotes?: StoryQuote[]; projectId?: string | null; mdaId?: string | null; areaId?: string | null; links?: Partial<StoryLinks>;
  heroMediaId?: string | null; beforeMediaId?: string | null; afterMediaId?: string | null;
}

export function slugify(t: string) { return t.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_-]+/g, "-").slice(0, 70) || "story"; }
async function uniqueSlug(title: string, exceptId?: string) {
  const base = slugify(title);
  for (let i = 0; i < 50; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    const [hit] = await db.select({ id: schema.stories.id }).from(schema.stories).where(eq(schema.stories.slug, slug));
    if (!hit || hit.id === exceptId) return slug;
  }
  return `${base}-${randomUUID().slice(0, 6)}`;
}

async function areaPathOf(id?: string | null) {
  if (!id) return null;
  const [a] = await db.select({ path: schema.areas.path }).from(schema.areas).where(eq(schema.areas.id, id));
  return a?.path ?? null;
}

const cleanLinks = (l?: Partial<StoryLinks>): StoryLinks => ({ projects: [...new Set(l?.projects ?? [])], mdas: [...new Set(l?.mdas ?? [])], areas: [...new Set(l?.areas ?? [])], indicators: [...new Set(l?.indicators ?? [])] });

/** Create or update a story. Published stories can only be edited by publishers. */
export async function saveStory(actor: Actor, id: string | null, input: StoryInput, meta: { source?: "manual" | "rules" | "ai"; sources?: StorySource[] } = {}) {
  if (!input.title?.trim()) throw new Error("A story needs a title.");
  if (!isStoryKind(input.kind)) throw new Error("Unknown story type.");
  let mdaId = input.mdaId ?? null, areaId = input.areaId ?? null;
  if (input.projectId) {
    const [p] = await db.select({ mdaId: schema.projects.mdaId, areaId: schema.projects.areaId }).from(schema.projects).where(eq(schema.projects.id, input.projectId));
    if (!p) throw new Error("Linked project not found.");
    mdaId = mdaId ?? p.mdaId; areaId = areaId ?? p.areaId;
  }
  const scopeRec = { mdaId, areaPath: await areaPathOf(areaId) };
  if (!canOn(actor, "content.edit", scopeRec)) throw new Error("Not allowed for this MDA / area.");
  const links = cleanLinks(input.links);
  if (input.projectId && !links.projects.includes(input.projectId)) links.projects.unshift(input.projectId);
  if (mdaId && !links.mdas.includes(mdaId)) links.mdas.unshift(mdaId);
  if (areaId && !links.areas.includes(areaId)) links.areas.unshift(areaId);
  const values = {
    kind: input.kind, title: input.title.trim().slice(0, 200), dek: (input.dek ?? "").slice(0, 500), body: (input.body ?? "").slice(0, 40_000), byline: input.byline ?? null,
    featured: !!input.featured && can(actor, "content.publish"), quotes: (input.quotes ?? []).filter((q) => q.text?.trim()).slice(0, 6), projectId: input.projectId ?? null, mdaId, areaId, links,
    heroMediaId: input.heroMediaId ?? null, beforeMediaId: input.beforeMediaId ?? null, afterMediaId: input.afterMediaId ?? null, updatedAt: new Date(),
  };
  if (!id) {
    const [row] = await db.insert(schema.stories).values({ ...values, slug: await uniqueSlug(values.title), source: meta.source ?? "manual", sources: meta.sources ?? [], authorId: actor.id, lifecycle: "draft" }).returning();
    await audit({ actorId: actor.id, action: "story.create", entityType: "story", entityId: row.id, after: { title: row.title, kind: row.kind, source: row.source } });
    await reindex(row.id);
    return row;
  }
  const [cur] = await db.select().from(schema.stories).where(eq(schema.stories.id, id));
  if (!cur) throw new Error("Story not found.");
  if (!canOn(actor, "content.edit", { mdaId: cur.mdaId, areaPath: await areaPathOf(cur.areaId) })) throw new Error("Not allowed for this MDA / area.");
  if ((cur.lifecycle === "published" || cur.lifecycle === "archived") && !can(actor, "content.publish")) throw new Error("Only the M&E directorate can edit a published story. Ask them to unpublish it first.");
  if (cur.lifecycle === "trashed") throw new Error("Restore the story before editing it.");
  const slug = cur.title === values.title ? cur.slug : await uniqueSlug(values.title, id);
  const [row] = await db.update(schema.stories).set({ ...values, slug }).where(eq(schema.stories.id, id)).returning();
  await audit({ actorId: actor.id, action: "story.update", entityType: "story", entityId: id, ...diff(cur as unknown as Record<string, unknown>, values as unknown as Record<string, unknown>) });
  await reindex(id);
  return row;
}

async function reindex(id: string) { const { enqueue } = await import("./queue"); await enqueue("search.index", { type: "story", id }); }

/** Upload photos to a story (gallery by default). Staff uploads are approved; they show publicly once the story is published. */
export async function addStoryPhotos(actor: Actor, storyId: string, files: { name: string; type: string; data: Buffer; caption?: string }[], role: "gallery" | "hero" | "before" | "after" = "gallery") {
  const [st] = await db.select().from(schema.stories).where(eq(schema.stories.id, storyId));
  if (!st) throw new Error("Story not found.");
  if (!canOn(actor, "content.edit", { mdaId: st.mdaId, areaPath: await areaPathOf(st.areaId) })) throw new Error("Not allowed.");
  const s = await loadSettings();
  const ids: string[] = [];
  for (const f of files) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) throw new Error(`${f.name}: only JPEG, PNG or WebP photos.`);
    if (f.data.length > s.rules.uploadMaxMb * 1024 * 1024) throw new Error(`${f.name}: larger than ${s.rules.uploadMaxMb} MB.`);
    const key = `stories/${storyId}/${randomUUID()}.${f.type.split("/")[1]}`;
    await putObject(key, f.data, f.type);
    const [m] = await db.insert(schema.media).values({ ownerType: "story", ownerId: storyId, key, contentType: f.type, filename: f.name.slice(0, 120), size: f.data.length, caption: f.caption?.slice(0, 300) ?? null, approved: true, stage: role === "before" || role === "after" ? role : null, uploadedBy: actor.id }).returning();
    ids.push(m.id);
    const { enqueue } = await import("./queue");
    await enqueue("media.process", { mediaId: m.id });
  }
  if (ids.length && role !== "gallery") await db.update(schema.stories).set({ [role === "hero" ? "heroMediaId" : role === "before" ? "beforeMediaId" : "afterMediaId"]: ids[0] } as never).where(eq(schema.stories.id, storyId));
  await audit({ actorId: actor.id, action: "story.photos", entityType: "story", entityId: storyId, meta: { count: ids.length, role } });
  return ids;
}

export interface StoryCardData { id: string; slug: string; kind: StoryKind; kindLabel: string; title: string; dek: string; img: string | null; place: string; minutes: number; lifecycle: string; publishedAt: Date | null }

/** Story list for a context. Public: published only. */
export async function listStories(o: { publicOnly: boolean; projectId?: string; mdaId?: string; areaPath?: string; limit?: number; kind?: StoryKind; actor?: Actor | null; featuredFirst?: boolean }): Promise<StoryCardData[]> {
  const conds = [o.publicOnly ? eq(schema.stories.lifecycle, "published") : sql`${schema.stories.lifecycle} <> 'trashed'`];
  if (o.kind) conds.push(eq(schema.stories.kind, o.kind));
  if (o.projectId) conds.push(sql`(${schema.stories.projectId} = ${o.projectId} or ${schema.stories.links}->'projects' ? ${o.projectId})`);
  if (o.mdaId) conds.push(sql`(${schema.stories.mdaId} = ${o.mdaId} or ${schema.stories.links}->'mdas' ? ${o.mdaId})`);
  const rows = await db.select({ st: schema.stories, path: schema.areas.path, area: schema.areas.name }).from(schema.stories).leftJoin(schema.areas, eq(schema.areas.id, schema.stories.areaId))
    .where(and(...conds)).orderBy(...(o.featuredFirst ? [desc(schema.stories.featured)] : []), desc(sql`coalesce(${schema.stories.publishedAt}, ${schema.stories.updatedAt})`)).limit(200);
  let list = rows;
  if (o.areaPath) {
    const linkedAreaIds = [...new Set(rows.flatMap((r) => r.st.links.areas ?? []))];
    const paths = linkedAreaIds.length ? new Map((await db.select({ id: schema.areas.id, path: schema.areas.path }).from(schema.areas).where(inArray(schema.areas.id, linkedAreaIds))).map((a) => [a.id, a.path])) : new Map<string, string>();
    list = rows.filter((r) => (r.path ?? "").startsWith(o.areaPath!) || (r.st.links.areas ?? []).some((a) => (paths.get(a) ?? "").startsWith(o.areaPath!)));
  }
  if (!o.publicOnly && o.actor) {
    const { inScope } = await import("./rbac");
    list = list.filter((r) => r.st.lifecycle === "published" || inScope(o.actor!, { mdaId: r.st.mdaId, areaPath: r.path }));
  }
  list = list.slice(0, o.limit ?? 12);
  const heroIds = list.map((r) => r.st.heroMediaId).filter((x): x is string => !!x);
  const heroes = heroIds.length ? new Map((await db.select().from(schema.media).where(inArray(schema.media.id, heroIds))).map((m) => [m.id, m])) : new Map();
  return Promise.all(list.map(async (r) => {
    let img: string | null = null;
    const h = r.st.heroMediaId ? heroes.get(r.st.heroMediaId) : null;
    if (h) img = photoUrl(h, o.publicOnly ? "public" : "thumb");
    else if (r.st.projectId) { const ph = await projectPhotos(r.st.projectId, o.publicOnly); img = ph.at(-1)?.url ?? null; }
    return { id: r.st.id, slug: r.st.slug, kind: r.st.kind as StoryKind, kindLabel: STORY_KINDS[r.st.kind as StoryKind] ?? r.st.kind, title: r.st.title, dek: r.st.dek, img, place: r.area ?? "", minutes: Math.max(1, Math.round(r.st.body.split(/\s+/).length / 220)), lifecycle: r.st.lifecycle, publishedAt: r.st.publishedAt };
  }));
}

/** A full story with its photos. Public callers get null unless the story is published. */
export async function getStory(idOrSlug: string, publicOnly: boolean) {
  const isId = /^[0-9a-f-]{36}$/.test(idOrSlug);
  const [st] = await db.select().from(schema.stories).where(isId ? eq(schema.stories.id, idOrSlug) : eq(schema.stories.slug, idOrSlug));
  if (!st || (publicOnly && st.lifecycle !== "published")) return null;
  const media = await db.select().from(schema.media).where(and(eq(schema.media.ownerType, "story"), eq(schema.media.ownerId, st.id))).orderBy(schema.media.createdAt);
  const v = publicOnly ? "public" : "original";
  // Hero / before / after may point at story uploads or at site-visit photos of the linked project.
  const chosenIds = [st.heroMediaId, st.beforeMediaId, st.afterMediaId].filter((x): x is string => !!x && !media.some((m) => m.id === x));
  const extra = chosenIds.length ? await db.select().from(schema.media).where(inArray(schema.media.id, chosenIds)) : [];
  const { isMediaPublic } = await import("./media-access");
  const allowed = publicOnly ? (await Promise.all(extra.map(async (m) => ((await isMediaPublic(m)) ? m : null)))).filter((m): m is NonNullable<typeof m> => !!m) : extra;
  const pool = [...media, ...allowed];
  const ph = (id: string | null) => { const m = pool.find((x) => x.id === id); const url = m ? photoUrl(m, v) : null; return m && url ? { url, caption: m.caption ?? m.aiCaption ?? "" } : null; };
  let before = ph(st.beforeMediaId), after = ph(st.afterMediaId);
  if ((!before || !after) && st.projectId && (st.kind === "before_after" || st.kind === "field_visit")) {
    const tl = stageTimeline(await projectPhotos(st.projectId, publicOnly));
    before = before ?? (tl.before ? { url: tl.before.url, caption: tl.before.caption } : null);
    after = after ?? (tl.after ? { url: tl.after.url, caption: tl.after.caption } : null);
  }
  const gallery = media.filter((m) => m.id !== st.heroMediaId && (!publicOnly || (m.approved && m.publicKey))).map((m) => ({ id: m.id, url: photoUrl(m, v) ?? "", thumb: photoUrl(m, "thumb") ?? photoUrl(m, v) ?? "", caption: m.caption ?? m.aiCaption ?? "" })).filter((g) => g.url);
  let hero = ph(st.heroMediaId) ?? after ?? (gallery[0] ? { url: gallery[0].url, caption: gallery[0].caption } : null);
  if (!hero && st.projectId) { const last = (await projectPhotos(st.projectId, publicOnly)).at(-1); if (last) hero = { url: last.url, caption: last.caption }; }
  return { st, hero, before, after, gallery, media };
}

/* ---------------- drafting ---------------- */

export type DraftFrom = { type: "site_visit" | "source_file" | "citizen_report" | "project"; id: string };

/** Build a story draft from records. Always a draft; AI wording only when configured; figures stay live tokens. */
export async function draftStory(actor: Actor, from: DraftFrom) {
  const s = await loadSettings();
  const tz = s.profile.timezone;
  let projectId: string | null = null, kind: StoryKind = "impact", title = "", dek = "", paras: string[] = [], quotes: StoryQuote[] = [];
  const sources: StorySource[] = [];
  const facts: string[] = [];
  if (from.type === "site_visit") {
    const [v] = await db.select({ v: schema.siteVisits, p: schema.projects, officer: schema.users.displayName }).from(schema.siteVisits).innerJoin(schema.projects, eq(schema.projects.id, schema.siteVisits.projectId)).leftJoin(schema.users, eq(schema.users.id, schema.siteVisits.officerId)).where(eq(schema.siteVisits.id, from.id));
    if (!v) throw new Error("Site visit not found.");
    projectId = v.p.id; kind = "field_visit";
    title = `On site: ${v.p.title}`;
    dek = `What a monitoring officer found on ${fmtDate(v.v.visitedAt, tz)}.`;
    paras.push(`On ${fmtDate(v.v.visitedAt, tz)}, ${v.officer ?? "a monitoring officer"} visited ${v.p.title}${v.v.physicalProgress != null ? ` and recorded ${Math.round(v.v.physicalProgress)}% of the works in place` : ""}.`);
    if (v.v.observations) paras.push(v.v.observations);
    if (v.v.issues) paras.push(`Issues raised: ${v.v.issues}`);
    sources.push({ type: "site_visit", id: v.v.id, label: `Site visit, ${fmtDate(v.v.visitedAt, tz)}` });
    facts.push(`visit date ${fmtDate(v.v.visitedAt, tz)}`, `observations: ${v.v.observations ?? ""}`, `issues: ${v.v.issues ?? ""}`);
  } else if (from.type === "citizen_report") {
    const [r] = await db.select().from(schema.citizenReports).where(eq(schema.citizenReports.id, from.id));
    if (!r) throw new Error("Report not found.");
    if (r.moderation !== "approved") throw new Error("Approve the report in moderation before using it in a story.");
    projectId = r.projectId; kind = "voice";
    title = r.title; dek = "A resident's report and what happened next.";
    paras.push(r.description);
    quotes = [{ text: r.description.split(/(?<=[.!?])\s/)[0].slice(0, 220), by: "A resident", role: "citizen report" }];
    sources.push({ type: "citizen_report", id: r.id, label: `Citizen report ${r.trackingCode}` });
    facts.push(`report: ${r.description.slice(0, 1200)}`, `status: ${r.status}`);
  } else if (from.type === "source_file") {
    const [f] = await db.select().from(schema.sourceFiles).where(eq(schema.sourceFiles.id, from.id));
    if (!f) throw new Error("Document not found.");
    const ex = f.extracted as { kind?: string; pages?: string[] } | null;
    const text = ex?.kind === "text" ? (ex.pages ?? []).join("\n").slice(0, 4000) : "";
    title = f.filename.replace(/\.[a-z]+$/i, "").replace(/[-_]+/g, " ");
    dek = "Highlights from an uploaded report.";
    paras = text.split(/\n{2,}/).map((x) => x.trim()).filter((x) => x.length > 60).slice(0, 4);
    if (!paras.length) paras = ["Summarise the key points of this document here."];
    sources.push({ type: "source_file", id: f.id, label: f.visibility === "public" ? f.filename : "Internal document" });
    facts.push(`document text: ${text}`);
  } else {
    projectId = from.id; kind = "before_after";
  }
  if (projectId) {
    const [p] = await db.select({ p: schema.projects, area: schema.areas.name }).from(schema.projects).leftJoin(schema.areas, eq(schema.areas.id, schema.projects.areaId)).where(eq(schema.projects.id, projectId));
    if (p) {
      if (!title) title = `${p.p.title}: before and after`;
      if (!dek) dek = `How the works in ${p.area ?? "the community"} are changing daily life.`;
      paras.push(`Monitoring officers have verified [[project.progress:${p.p.id}]] of the works. The contractor has been paid [[project.paid:${p.p.id}]] of a [[project.contract:${p.p.id}]] contract.`);
      if (!sources.some((x) => x.type === "project")) sources.push({ type: "project", id: p.p.id, label: `${p.p.code} · ${p.p.title}` });
      facts.push(`project: ${p.p.title}; area: ${p.area ?? ""}; status: ${p.p.status}`);
    }
  }
  let source: "rules" | "ai" = "rules";
  const prompt = `You write short, warm, factual stories for a state government monitoring & evaluation portal, for ordinary readers.
Use ONLY these facts. Do not invent people, names, numbers or dates. Do not write any numbers: keep the [[...]] figure tokens exactly as given, they are replaced with live data.
Facts:
${facts.join("\n").slice(0, 5000)}
Figure tokens you may reuse: ${paras.join(" ").match(/\[\[[^\]]+\]\]/g)?.join(" ") ?? "(none)"}
Reply with only JSON: {"title": "<= 12 words", "dek": "one sentence", "paragraphs": ["3 to 5 short paragraphs"], "quote": "a short quote taken word for word from the facts, or null"}`;
  const ai = await runModel("story.draft", "text", chatInput(prompt, 900), { entityType: from.type, entityId: from.id, requestedBy: actor.id });
  if (ai.ok && ai.text) {
    const j = parseJson<{ title?: string; dek?: string; paragraphs?: string[]; quote?: string | null }>(ai.text);
    if (j?.paragraphs?.length) {
      // Keep the AI wording but never let it introduce figures: strip digits outside tokens, then re-append live figures.
      const tokens: string[] = [...(paras.join(" ").match(/\[\[[^\]]+\]\]/g) ?? [])];
      const safe = j.paragraphs.map((x) => x.replace(/\[\[[^\]]+\]\]/g, (t) => (tokens.includes(t) ? t : "")).replace(/(?<!\[\[[^\]]*)\b\d[\d,.]*%?/g, "").replace(/\s{2,}/g, " ").trim()).filter(Boolean);
      const tokenPara = paras.find((x) => /\[\[/.test(x));
      paras = tokenPara && !safe.some((x) => /\[\[/.test(x)) ? [...safe, tokenPara] : safe;
      title = j.title?.trim() || title; dek = j.dek?.trim() || dek;
      if (j.quote && facts.join(" ").includes(j.quote)) quotes = [{ text: j.quote, by: quotes[0]?.by ?? "From the record", role: quotes[0]?.role }];
      source = "ai";
    }
  }
  const row = await saveStory(actor, null, { kind, title, dek, body: paras.join("\n\n"), projectId, quotes, byline: null }, { source, sources });
  await audit({ actorId: actor.id, action: "story.draft", entityType: "story", entityId: row.id, meta: { from, source, aiJob: ai.jobId ?? null } });
  return row;
}
