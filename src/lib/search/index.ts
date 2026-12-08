/**
 * Search index: one row per searchable record (long documents are chunked), with visibility and scope
 * columns so permission filtering happens in SQL before ranking. Rebuilt per record by the "search.index"
 * job and fully by "search.reindex" (seed + nightly). Citizen PII (name/phone/email) is never indexed.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { isMediaPublic } from "../media-access";
import { embedText } from "./embed";
import { periodKeywords, periodLong, type PeriodType } from "../me-reports";

export interface Doc {
  chunk?: number; title: string; body?: string; sub?: string; url: string; publicUrl?: string; facets?: Record<string, string>;
  visibility: "public" | "internal"; published: boolean; mdaId?: string | null; areaPath?: string | null; thumbKey?: string | null; restricted?: boolean;
}

const clip = (t: string | null | undefined, n = 6000) => (t ?? "").replace(/\s+/g, " ").trim().slice(0, n);

async function names() {
  const [mdas, areas, sectors, fys] = await Promise.all([
    db.select().from(schema.mdas), db.select().from(schema.areas), db.select().from(schema.sectors), db.select().from(schema.fiscalYears),
  ]);
  return { mda: new Map(mdas.map((m) => [m.id, m])), area: new Map(areas.map((a) => [a.id, a])), sector: new Map(sectors.map((s) => [s.id, s])), fy: new Map(fys.map((f) => [f.id, f])) };
}
type Names = Awaited<ReturnType<typeof names>>;

async function latestThumb(projectId: string) {
  const [m] = await db.select({ t: schema.media.thumbKey }).from(schema.media).innerJoin(schema.siteVisits, eq(schema.siteVisits.id, schema.media.ownerId))
    .where(and(eq(schema.media.ownerType, "site_visit"), eq(schema.media.approved, true), eq(schema.siteVisits.status, "verified"), eq(schema.siteVisits.projectId, projectId)))
    .orderBy(sql`${schema.siteVisits.visitedAt} desc`).limit(1);
  return m?.t ?? null;
}

/** Documents for one entity. Returns [] when the record is gone or trashed. */
export async function buildDocs(type: string, id: string, n?: Names): Promise<Doc[]> {
  const N = n ?? (await names());
  const areaPath = (aid?: string | null) => (aid ? N.area.get(aid)?.path ?? null : null);
  switch (type) {
    case "project": {
      const [p] = await db.select({ p: schema.projects, c: schema.contractors.name }).from(schema.projects).leftJoin(schema.contractors, eq(schema.contractors.id, schema.projects.contractorId)).where(eq(schema.projects.id, id));
      if (!p || p.p.lifecycle === "trashed") return [];
      const pub = p.p.lifecycle === "published";
      const mda = N.mda.get(p.p.mdaId), area = p.p.areaId ? N.area.get(p.p.areaId) : null, sector = p.p.sectorId ? N.sector.get(p.p.sectorId) : null;
      return [{ title: `${p.p.title}`, body: clip(`${p.p.description ?? ""} ${p.p.code} ${p.c ?? ""} ${p.p.status}`), sub: [mda?.shortName ?? mda?.name, area?.name, `${Math.round(p.p.physicalProgress)}% complete`].filter(Boolean).join(" · "),
        url: `/projects/${id}`, publicUrl: pub ? `/open-data/projects/${id}` : "", facets: { kind: "project", mda: mda?.name ?? "", area: area?.name ?? "", sector: sector?.name ?? "", status: p.p.status, code: p.p.code },
        visibility: pub ? "public" : "internal", published: pub, mdaId: p.p.mdaId, areaPath: areaPath(p.p.areaId), thumbKey: await latestThumb(id) }];
    }
    case "budget_line": {
      const [b] = await db.select().from(schema.budgetLines).where(eq(schema.budgetLines.id, id));
      if (!b || b.lifecycle === "trashed") return [];
      const fy = N.fy.get(b.fiscalYearId), mda = N.mda.get(b.mdaId), area = b.areaId ? N.area.get(b.areaId) : null;
      const pub = b.lifecycle === "published" && !!fy?.published;
      return [{ title: b.description, body: b.code, sub: [b.code, mda?.shortName ?? mda?.name, area?.name, fy?.label].filter(Boolean).join(" · "), url: `/budget/lines/${id}`, publicUrl: pub ? `/open-data/budget-lines/${id}` : "",
        facets: { kind: "budget", mda: mda?.name ?? "", area: area?.name ?? "", fy: fy?.label ?? "", code: b.code }, visibility: pub ? "public" : "internal", published: pub, mdaId: b.mdaId, areaPath: areaPath(b.areaId) }];
    }
    case "mda": {
      const m = N.mda.get(id); if (!m) return [];
      return [{ title: m.name, body: `${m.shortName ?? ""} ${m.kind} ${m.code}`, sub: [m.shortName, m.sectorId ? N.sector.get(m.sectorId)?.name : null].filter(Boolean).join(" · "), url: `/dashboard/mda/${id}`, publicUrl: `/open-data/mdas/${id}`, facets: { kind: "mda", code: m.code }, visibility: "public", published: true, mdaId: id }];
    }
    case "area": {
      const a = N.area.get(id); if (!a) return [];
      const parent = a.parentId ? N.area.get(a.parentId)?.name : null;
      return [{ title: a.name, body: `${a.code} ${a.level}`, sub: [a.level, parent].filter(Boolean).join(" · "), url: `/dashboard/area/${id}`, publicUrl: `/open-data/places/${id}`, facets: { kind: "place", level: String(a.level) }, visibility: "public", published: true, areaPath: a.path }];
    }
    case "indicator": {
      const [i] = await db.select().from(schema.indicators).where(eq(schema.indicators.id, id));
      if (!i) return [];
      const mda = i.mdaId ? N.mda.get(i.mdaId) : null;
      return [{ title: i.name, body: `${i.code} ${i.unit} ${i.dataSource ?? ""}`, sub: [i.code, mda?.shortName ?? mda?.name, i.unit].filter(Boolean).join(" · "), url: `/results/indicators/${id}`, publicUrl: i.published ? `/open-data/indicators/${id}` : "",
        facets: { kind: "indicator", mda: mda?.name ?? "" }, visibility: i.published ? "public" : "internal", published: i.published, mdaId: i.mdaId }];
    }
    case "evaluation": {
      const [e] = await db.select().from(schema.evaluations).where(eq(schema.evaluations.id, id));
      if (!e || e.lifecycle === "trashed") return [];
      const mda = e.mdaId ? N.mda.get(e.mdaId) : null;
      // No public evaluation page: published evaluations surface publicly through their news/report items.
      return [{ title: e.title, body: clip(`${e.tor ?? ""} ${e.findings ?? ""}`), sub: [e.kind, mda?.shortName ?? mda?.name, e.stage].filter(Boolean).join(" · "), url: `/evaluations/${id}`, facets: { kind: "evaluation" }, visibility: "internal", published: e.lifecycle === "published", mdaId: e.mdaId }];
    }
    case "story": {
      const [s] = await db.select().from(schema.stories).where(eq(schema.stories.id, id));
      if (!s || s.lifecycle === "trashed") return [];
      const pub = s.lifecycle === "published";
      const hero = s.heroMediaId ? (await db.select({ t: schema.media.thumbKey }).from(schema.media).where(eq(schema.media.id, s.heroMediaId)))[0]?.t : null;
      const body = s.body.replace(/\[\[[^\]]*\]\]/g, " ");
      return [{ title: s.title, body: clip(`${s.dek} ${body} ${s.quotes.map((q) => q.text).join(" ")}`), sub: [s.kind.replace(/_/g, " "), s.areaId ? N.area.get(s.areaId)?.name : null].filter(Boolean).join(" · "), url: `/newsroom/${id}`, publicUrl: pub ? `/stories/${s.slug}` : "",
        facets: { kind: "story" }, visibility: pub ? "public" : "internal", published: pub, mdaId: s.mdaId, areaPath: areaPath(s.areaId), thumbKey: hero ?? (s.projectId ? await latestThumb(s.projectId) : null) }];
    }
    case "content_item": {
      const [c] = await db.select().from(schema.contentItems).where(eq(schema.contentItems.id, id));
      if (!c || c.lifecycle === "trashed") return [];
      const pub = c.lifecycle === "published";
      return [{ title: c.title, body: clip(c.body), sub: c.kind.replace(/_/g, " "), url: `/content/${id}`, publicUrl: pub ? `/open-data/news/${id}` : "", facets: { kind: "news" }, visibility: pub ? "public" : "internal", published: pub, mdaId: c.mdaId, areaPath: areaPath(c.areaId) }];
    }
    case "me_report": {
      const [r] = await db.select().from(schema.meReports).where(eq(schema.meReports.id, id));
      if (!r || r.lifecycle === "trashed") return [];
      const pub = r.lifecycle === "published";
      const mda = r.mdaId ? N.mda.get(r.mdaId) : null;
      const p = { periodType: r.periodType as PeriodType, year: r.year, quarter: r.quarter, month: r.month };
      const thumb = r.coverMediaId ? (await db.select({ t: schema.media.thumbKey }).from(schema.media).where(eq(schema.media.id, r.coverMediaId)))[0]?.t ?? null : null;
      return [{ title: r.title, body: clip(`${r.summary} ${r.highlights.map((h) => `${h.label} ${h.value}`).join(" ")} ${r.body}`), sub: [periodLong(p), mda?.shortName ?? mda?.name, r.publisher].filter(Boolean).join(" · "),
        url: `/publications/${id}`, publicUrl: pub ? `/me-reports/${r.slug}` : "", facets: { kind: "me_report", period: periodKeywords(p), mda: mda?.name ?? "" }, visibility: pub ? "public" : "internal", published: pub, mdaId: r.mdaId, thumbKey: thumb }];
    }
    case "citizen_report": {
      const [r] = await db.select().from(schema.citizenReports).where(eq(schema.citizenReports.id, id));
      if (!r || r.moderation === "spam") return [];
      const pub = r.moderation === "approved";
      // PII (reporter name, phone, email) is deliberately not indexed.
      return [{ title: r.title, body: clip(`${r.descriptionEn ?? ""} ${r.description}`, 2000), sub: [r.category, r.areaId ? N.area.get(r.areaId)?.name : null, r.status].filter(Boolean).join(" · "), url: `/feedback/${id}`, publicUrl: pub ? `/open-data/reports/${r.trackingCode}` : "",
        facets: { kind: "report", code: r.trackingCode }, visibility: pub ? "public" : "internal", published: pub, mdaId: r.mdaId, areaPath: areaPath(r.areaId) }];
    }
    case "source_file": {
      const [f] = await db.select().from(schema.sourceFiles).where(eq(schema.sourceFiles.id, id));
      if (!f) return [];
      const pub = f.visibility === "public";
      const ex = f.extracted as { kind?: string; pages?: string[]; sheets?: { name: string; rows: unknown[][] }[] } | null;
      let parts: string[] = [];
      if (ex?.kind === "text") parts = (ex.pages ?? []).map((p) => clip(p, 4000));
      else if (ex?.kind === "table") parts = (ex.sheets ?? []).map((s) => clip(`${s.name} ${(s.rows ?? []).slice(0, 80).map((r) => r.join(" ")).join(" ")}`, 4000));
      if (!parts.length) parts = [""];
      const mda = f.mdaId ? N.mda.get(f.mdaId) : null;
      return parts.slice(0, 40).map((body, i) => ({ chunk: i, title: f.filename, body, sub: [f.fileType.toUpperCase(), mda?.shortName ?? mda?.name, parts.length > 1 ? `${ex?.kind === "table" ? "sheet" : "page"} ${i + 1}` : null].filter(Boolean).join(" · "),
        url: `/ingest/${id}`, publicUrl: pub ? `/open-data/sources/${id}` : "", facets: { kind: "document" }, visibility: pub ? "public" : "internal", published: pub, mdaId: f.mdaId, areaPath: areaPath(f.areaId), restricted: !pub }));
    }
    case "photo": {
      const [m] = await db.select().from(schema.media).where(eq(schema.media.id, id));
      if (!m || !m.contentType.startsWith("image/")) return [];
      const caption = m.caption || m.aiCaption;
      if (!caption) return [];
      let projectId: string | null = null, staffUrl = "", mdaId: string | null = null, aPath: string | null = null, publicUrl = "", ctx = "";
      if (m.ownerType === "site_visit") {
        const [v] = await db.select({ p: schema.projects }).from(schema.siteVisits).innerJoin(schema.projects, eq(schema.projects.id, schema.siteVisits.projectId)).where(eq(schema.siteVisits.id, m.ownerId));
        if (v) { projectId = v.p.id; staffUrl = `/projects/${v.p.id}#photos`; publicUrl = `/open-data/projects/${v.p.id}#photos`; mdaId = v.p.mdaId; aPath = areaPath(v.p.areaId); ctx = v.p.title; }
      } else if (m.ownerType === "story") {
        const [s] = await db.select().from(schema.stories).where(eq(schema.stories.id, m.ownerId));
        if (s) { staffUrl = `/newsroom/${s.id}`; publicUrl = `/stories/${s.slug}`; mdaId = s.mdaId; aPath = areaPath(s.areaId); ctx = s.title; }
      } else if (m.ownerType === "citizen_report") {
        const [r] = await db.select().from(schema.citizenReports).where(eq(schema.citizenReports.id, m.ownerId));
        if (r) { staffUrl = `/feedback/${r.id}`; publicUrl = `/open-data/reports/${r.trackingCode}`; mdaId = r.mdaId; aPath = areaPath(r.areaId); ctx = r.title; }
      }
      if (!staffUrl) return [];
      const pub = await isMediaPublic(m);
      void projectId;
      return [{ title: caption, body: ctx, sub: ctx, url: staffUrl, publicUrl: pub ? publicUrl : "", facets: { kind: "photo" }, visibility: pub ? "public" : "internal", published: pub, mdaId, areaPath: aPath, thumbKey: pub ? m.thumbKey : m.thumbKey ?? m.key }];
    }
    default: return [];
  }
}

/** Replace the index rows of one entity. Project changes also refresh their photos. */
export async function indexEntity(type: string, id: string, n?: Names, opts: { embed?: boolean } = {}) {
  const docs = await buildDocs(type, id, n);
  await writeDocs(type, id, docs, opts.embed ?? true);
  if (type === "project" && !n) {
    const ms = await db.select({ id: schema.media.id }).from(schema.media).innerJoin(schema.siteVisits, eq(schema.siteVisits.id, schema.media.ownerId)).where(and(eq(schema.media.ownerType, "site_visit"), eq(schema.siteVisits.projectId, id)));
    for (const m of ms) await writeDocs("photo", m.id, await buildDocs("photo", m.id), opts.embed ?? true);
  }
  if ((type === "citizen_report" || type === "story") && !n) {
    const ms = await db.select({ id: schema.media.id }).from(schema.media).where(and(eq(schema.media.ownerType, type), eq(schema.media.ownerId, id)));
    for (const m of ms) await writeDocs("photo", m.id, await buildDocs("photo", m.id), opts.embed ?? true);
  }
  return docs.length;
}

async function writeDocs(type: string, id: string, docs: Doc[], embed: boolean) {
  await db.transaction(async (tx) => {
    await tx.delete(schema.searchDocs).where(and(eq(schema.searchDocs.entityType, type), eq(schema.searchDocs.entityId, id)));
    for (const [i, d] of docs.entries()) {
      const facetText = Object.values(d.facets ?? {}).join(" ") + " " + (d.sub ?? "");
      await tx.insert(schema.searchDocs).values({
        entityType: type, entityId: id, chunk: d.chunk ?? i, title: d.title.slice(0, 300), body: d.body ?? "", url: d.url, publicUrl: d.publicUrl ?? "", sub: d.sub ?? "", facets: d.facets ?? {},
        visibility: d.visibility, published: d.published, mdaId: d.mdaId ?? null, areaPath: d.areaPath ?? null, thumbKey: d.thumbKey ?? null, restricted: !!d.restricted,
        tsv: sql`setweight(to_tsvector('simple', unaccent(${d.title})), 'A') || setweight(to_tsvector('simple', unaccent(${facetText})), 'B') || setweight(to_tsvector('simple', unaccent(${d.body ?? ""})), 'C')` as unknown as string,
      });
    }
  });
  if (embed) {
    for (const d of docs) {
      const v = await embedText(`${d.title}. ${d.sub ?? ""}. ${(d.body ?? "").slice(0, 1500)}`, { entityType: type, entityId: id });
      if (v) await db.execute(sql`update search_docs set embedding = ${`[${v.join(",")}]`}::vector where entity_type = ${type} and entity_id = ${id} and chunk = ${d.chunk ?? docs.indexOf(d)}`);
    }
  }
}

/** Full rebuild (seed, nightly). Embeddings only when an embedding model is configured. */
export async function reindexAll() {
  const N = await names();
  const ids = async (table: string) => ((await db.execute(sql`select id from ${sql.identifier(table)}`)) as unknown as { id: string }[]).map((r) => r.id);
  const sets: [string, string[]][] = [
    ["project", await ids("projects")], ["budget_line", await ids("budget_lines")], ["mda", [...N.mda.keys()]], ["area", [...N.area.keys()]],
    ["indicator", await ids("indicators")], ["evaluation", await ids("evaluations")], ["story", await ids("stories")], ["content_item", await ids("content_items")],
    ["citizen_report", await ids("citizen_reports")], ["source_file", await ids("source_files")], ["me_report", await ids("me_reports")],
    ["photo", (await db.select({ id: schema.media.id }).from(schema.media).where(inArray(schema.media.ownerType, ["site_visit", "story", "citizen_report"]))).map((r) => r.id)],
  ];
  const { embedAvailable } = await import("./embed");
  const embed = await embedAvailable();
  let n = 0;
  for (const [type, list] of sets) {
    const keep = new Set(list);
    // Drop rows for deleted records.
    const existing = await db.select({ id: schema.searchDocs.entityId }).from(schema.searchDocs).where(eq(schema.searchDocs.entityType, type));
    for (const e of new Set(existing.map((x) => x.id))) if (!keep.has(e)) await db.delete(schema.searchDocs).where(and(eq(schema.searchDocs.entityType, type), eq(schema.searchDocs.entityId, e)));
    for (const id of list) { const docs = await buildDocs(type, id, N); await writeDocs(type, id, docs, embed); n += docs.length; }
  }
  return n;
}
