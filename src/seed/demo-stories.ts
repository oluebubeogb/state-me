/**
 * Seeded stories, page summaries, hero images and search index. Uses the normal libraries (saveStory, transition,
 * rulesSummary) so seeded content goes through the same lifecycle and audit trail as real use.
 */
import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { actorFor } from "@/lib/auth";
import { addStoryPhotos, draftStory, saveStory, type StoryInput } from "@/lib/stories";
import { transition } from "@/lib/lifecycle-server";
import { rulesSummary, type SummaryPage } from "@/lib/summaries";
import { putObject } from "@/lib/storage";
import { publicCopy, thumbnail } from "@/lib/images";
import { setHero } from "@/lib/imagery";
import { reindexAll } from "@/lib/search/index";
import { demoImage, variant, frame } from "./demo-images";
import type { LoadedContent } from "./content-file";

export async function seedStories(L: LoadedContent | null = null) {
  const C = L?.content ?? null;
  const [dirU] = await db.select().from(schema.users).where(eq(schema.users.username, "me.director"));
  const [analystU] = await db.select().from(schema.users).where(eq(schema.users.username, "me.analyst"));
  if (!dirU) return { stories: 0 };
  const director = await actorFor(dirU);
  const author = analystU ? await actorFor(analystU) : director;
  const [sectors, projects, areas] = await Promise.all([db.select().from(schema.sectors), db.select().from(schema.projects).where(eq(schema.projects.lifecycle, "published")), db.select().from(schema.areas)]);
  const code = new Map(sectors.map((x) => [x.id, x.code]));
  const visits = await db.select().from(schema.siteVisits).where(eq(schema.siteVisits.status, "verified"));
  const nVisits = (pid: string) => visits.filter((v) => v.projectId === pid).length;
  const best = (sec: string) => projects.filter((p) => code.get(p.sectorId ?? "") === sec && p.physicalProgress >= 40).sort((a, b) => nVisits(b.id) - nVisits(a.id) || b.physicalProgress - a.physicalProgress)[0];
  const place = (p?: typeof projects[number]) => areas.find((a) => a.id === p?.areaId)?.name ?? "the community";

  const defs: { sec: string; input: (p: typeof projects[number]) => StoryInput; hero: string; gallery: string[] }[] = [
    { sec: "INF", hero: "road-after", gallery: ["voice-trader", "field-officer"], input: (p) => ({
      kind: "before_after", title: "The road that brought the market back", dek: "Two rainy seasons of mud cut traders off from their customers. A rebuilt township road changed the morning commute and the evening takings.",
      byline: "M&E field team", featured: true, projectId: p.id,
      quotes: [{ text: "In the rains, nobody came. Now the buses stop right here and I sell out before noon.", by: "Grace A.", role: "vegetable trader" }],
      body: `For most of the last two years, the stretch of road outside the market in ${place(p)} was more river than road. When it rained, buses stopped at the junction and customers stopped coming.\n\nMonitoring officers have visited the site every quarter, and have now verified [[project.progress:${p.id}]] of the works as complete. The contractor has been paid [[project.paid:${p.id}]] of a [[project.contract:${p.id}]] contract, so payment has followed the work rather than run ahead of it.\n\nThe biggest change is not the asphalt but the drains. Concrete side drains now carry storm water away from the market stalls.\n\nThere is still work to do: the finishing layer and road markings are due before handover, and officers will return to check them.`,
    }) },
    { sec: "WAS", hero: "hero-borehole", gallery: ["field-officer"], input: (p) => ({
      kind: "impact", title: "Water at the doorstep", dek: "A solar borehole replaced a long walk to a shrinking stream.", projectId: p.id, byline: "M&E field team",
      quotes: [{ text: "My daughters are in school in the morning now, not at the stream.", by: "Hauwa M.", role: "resident" }],
      body: `Before the borehole, families in ${place(p)} walked to a seasonal stream that dried up for months at a time.\n\nThe new solar-powered borehole was verified on a monitoring visit at [[project.progress:${p.id}]] complete. Residents have used the citizen reporting line to flag a broken tap, and the response is tracked publicly.\n\n> Water points only matter if they keep working. Officers will check the pump again next quarter.`,
    }) },
    { sec: "HLT", hero: "clinic-after", gallery: [], input: (p) => ({
      kind: "voice", title: "A clinic that stays open after dark", dek: "“Now I can bring my baby at night and there is light and a nurse.”", projectId: p.id,
      quotes: [{ text: "Now I can bring my baby at night and there is light and a nurse.", by: "Ngozi O.", role: "mother of two" }],
      body: `The renovated primary health centre in ${place(p)} now has solar lighting and a night shift.\n\nThe works are [[project.progress:${p.id}]] complete according to the last verified visit, and [[project.paid:${p.id}]] has been paid to the contractor.`,
    }) },
    { sec: "EDU", hero: "school-after", gallery: ["field-officer"], input: (p) => ({
      kind: "field_visit", title: "Off the floor and into desks", dek: "An M&E officer returns to a classroom she first photographed with a leaking roof.", projectId: p.id, byline: "Field officer",
      body: `On her first visit, the classrooms in ${place(p)} had no desks and a roof that leaked whenever it rained.\n\nThis term, pupils are in a new block. The officer verified [[project.progress:${p.id}]] of the works and logged the remaining snag list for the contractor.`,
    }) },
  ];
  let n = 0;
  if (C?.stories?.length) {
    const all = await db.select().from(schema.projects);
    for (const cs of C.stories) {
      const p = projects.find((x) => x.code === cs.project) ?? all.find((x) => x.code === cs.project);
      if (!p) continue;
      const fill = (t: string) => t.replaceAll("{place}", place(p)).replaceAll("{progress}", `[[project.progress:${p.id}]]`).replaceAll("{paid}", `[[project.paid:${p.id}]]`).replaceAll("{contract}", `[[project.contract:${p.id}]]`);
      const input: StoryInput = { kind: cs.kind as StoryInput["kind"], title: cs.title, dek: cs.dek, byline: cs.byline, featured: !!cs.featured, projectId: p.id, quotes: cs.quotes, body: fill(cs.body) };
      const st = await saveStory(author, null, input, { source: "manual", sources: [{ type: "project", id: p.id, label: `${p.code} · ${p.title}` }, ...visits.filter((v) => v.projectId === p.id).slice(0, 3).map((v) => ({ type: "site_visit" as const, id: v.id, label: `Verified site visit, ${v.visitedAt.toISOString().slice(0, 10)}` }))] });
      const files = [];
      for (const [k, [name, caption]] of ([[cs.hero, `${cs.title}, ${place(p)}`], ...(cs.gallery ?? [])] as [string, string][]).entries()) {
        const buf = await frame(name, 9000 + n * 17 + k, 1600).catch(() => null);
        if (buf) files.push({ name: `${name}.jpg`, type: "image/jpeg", data: buf, caption });
      }
      if (files.length) { await addStoryPhotos(author, st.id, files.slice(0, 1), "hero"); if (files.length > 1) await addStoryPhotos(author, st.id, files.slice(1), "gallery"); }
      await transition(author, "story", st.id, "submit");
      await transition(director, "story", st.id, "publish");
      n++;
    }
  }
  for (const d of C?.stories?.length ? [] : defs) {
    const p = best(d.sec);
    if (!p) continue;
    const st = await saveStory(author, null, d.input(p), { source: "manual", sources: [{ type: "project", id: p.id, label: `${p.code} · ${p.title}` }, ...visits.filter((v) => v.projectId === p.id).slice(0, 3).map((v) => ({ type: "site_visit" as const, id: v.id, label: `Verified site visit, ${v.visitedAt.toISOString().slice(0, 10)}` }))] });
    const files = [];
    for (const [k, name] of [d.hero, ...d.gallery].entries()) { const buf = await variant(name, 9000 + n * 17 + k, { full: true, width: 1600 }).catch(() => null); if (buf) files.push({ name: `${name}.jpg`, type: "image/jpeg", data: buf, caption: k === 0 ? `${d.input(p).title}: ${place(p)}` : name === "voice-trader" ? "A trader at her stall on the new kerb" : "A monitoring officer recording the visit" }); }
    if (files.length) { await addStoryPhotos(author, st.id, files.slice(0, 1), "hero"); if (files.length > 1) await addStoryPhotos(author, st.id, files.slice(1), "gallery"); }
    // Before/after: earliest and latest approved site-visit photos are used automatically.
    await transition(author, "story", st.id, "submit");
    await transition(director, "story", st.id, "publish");
    n++;
  }
  // One AI/rules-drafted story left in draft, to show the review workflow.
  const v = visits.find((x) => projects.some((p) => p.id === x.projectId && code.get(p.sectorId ?? "") === "INF"));
  if (v) await draftStory(author, { type: "site_visit", id: v.id });

  /* page summaries (rules wording, published by the M&E director) */
  const [mdas, inds] = await Promise.all([db.select().from(schema.mdas), db.select().from(schema.indicators).where(eq(schema.indicators.published, true))]);
  const pages: [SummaryPage, string][] = [["home", ""], ["open_data", ""], ["dashboard", ""], ...projects.slice(0, 40).map((p) => ["project", p.id] as [SummaryPage, string]), ...areas.filter((a) => a.level === 0).map((a) => ["area", a.id] as [SummaryPage, string]), ...mdas.map((m) => ["mda", m.id] as [SummaryPage, string]), ...inds.map((i) => ["indicator", i.id] as [SummaryPage, string])];
  const fys = await db.select().from(schema.fiscalYears);
  const fy = fys.find((f) => f.isCurrent) ?? fys.at(-1);
  for (const [page, id] of pages) {
    try {
      const r = await rulesSummary(page, id);
      const paras = page === "dashboard" && C?.dashboardNote ? [...r.paras, C.dashboardNote] : r.paras;
      await db.insert(schema.narratives).values({ kind: "page_summary", period: fy?.label ?? "current", scope: { page, id }, body: [`## ${r.headline}`, ...paras].join("\n\n"), source: "rules", lifecycle: "published", authorId: director.id, approvedBy: director.id });
    } catch { /* skip pages without data */ }
  }

  /* hero images */
  const heroes: [string, string, string][] = C?.heroes ? Object.entries(C.heroes).map(([slot, h]) => [slot, h!.image, h!.caption]) : [["home", "hero-borehole", "A solar borehole serving three communities"]];
  for (const [i, [slot, name, caption]] of heroes.entries()) {
    const hero = C ? await frame(name, 31 + i, 1920).catch(() => null) : await demoImage(name);
    if (!hero) continue;
    const ext = C ? "jpg" : "webp", type = C ? "image/jpeg" : "image/webp";
    const key = `site/${slot}-${randomUUID()}.${ext}`;
    await putObject(key, hero, type);
    const tk = key.replace(/\.\w+$/, "-thumb.webp"), pk = key.replace(/\.\w+$/, "-public.webp");
    await putObject(tk, await thumbnail(hero), "image/webp");
    await putObject(pk, await publicCopy(hero), "image/webp");
    const [m] = await db.insert(schema.media).values({ ownerType: "site_banner", ownerId: randomUUID(), key, thumbKey: tk, publicKey: pk, contentType: type, filename: `${slot}.${ext}`, size: hero.length, caption, approved: true }).returning();
    await setHero(slot as Parameters<typeof setHero>[0], m.id, caption);
  }
  const docs = await reindexAll();
  return { stories: n, docs };
}
