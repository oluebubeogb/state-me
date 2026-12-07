/**
 * Document ingestion: upload -> worker extracts -> mapping (tables) or structuring (text) -> review queue ->
 * a person edits and approves each item -> it is written to the main tables as a DRAFT, linked to its source.
 */
import { createHash } from "crypto";
import { and, eq, ilike } from "drizzle-orm";
import { db, schema } from "@/db";
import { putObject, getObject } from "../storage";
import { loadSettings } from "../settings";
import { audit } from "../audit";
import { can, canOn, inScope, type Actor } from "../rbac";
import { detectType, extract, type Extracted, type FileType } from "./extract";
import { FIELDS, guessTarget, parseDate, parseNumber, suggestMappingRules, TABLE_TARGETS, type TableTarget } from "./targets";
import { runModel, parseJson, chatInput } from "../ai/replicate";

export interface UploadInput { filename: string; body: Buffer; visibility: "public" | "private"; mdaId?: string | null; areaId?: string | null; fiscalYearId?: string | null; intent?: string }

export async function uploadSource(actor: Actor, f: UploadInput) {
  if (!can(actor, "ingest.upload")) throw new Error("Not allowed to upload.");
  const s = await loadSettings();
  if (f.body.length > s.rules.uploadMaxMb * 1024 * 1024) throw new Error(`File is larger than ${s.rules.uploadMaxMb} MB.`);
  if (!f.body.length) throw new Error("Empty file.");
  const type = detectType(f.filename, f.body);
  if (!type) throw new Error("Only CSV, XLSX, XLS, PDF and DOCX files are accepted (and the content must match the extension).");
  // MDA officers may only upload for their own MDA (default to it).
  let mdaId = f.mdaId || null;
  if (actor.role === "mda_officer") { if (mdaId && mdaId !== actor.mdaId) throw new Error("You can only upload for your own MDA."); mdaId = actor.mdaId; }
  let areaPath: string | null = null;
  if (f.areaId) { const [a] = await db.select({ path: schema.areas.path }).from(schema.areas).where(eq(schema.areas.id, f.areaId)); areaPath = a?.path ?? null; }
  if (!inScope(actor, { mdaId, areaPath: areaPath ?? actor.areaPath })) throw new Error("Outside your scope.");
  const sha256 = createHash("sha256").update(f.body).digest("hex");
  const key = `sources/${new Date().toISOString().slice(0, 7)}/${sha256.slice(0, 16)}-${f.filename.replace(/[^\w.\-]+/g, "_").slice(-80)}`;
  const contentType = { csv: "text/csv", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xls: "application/vnd.ms-excel", pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }[type];
  await putObject(key, f.body, contentType);
  const intent = f.intent && ["auto", "narrative", ...TABLE_TARGETS].includes(f.intent) ? f.intent : "auto";
  const [row] = await db.insert(schema.sourceFiles).values({ filename: f.filename.slice(0, 200), key, contentType, fileType: type, size: f.body.length, sha256, visibility: f.visibility === "public" ? "public" : "private", mdaId, areaId: f.areaId || null, fiscalYearId: f.fiscalYearId || null, intent, uploadedBy: actor.id }).returning();
  await audit({ actorId: actor.id, action: "source_file.upload", entityType: "source_file", entityId: row.id, after: { filename: row.filename, type, size: row.size, visibility: row.visibility, mdaId } });
  const { enqueue } = await import("../queue");
  await enqueue("ingest.extract", { sourceFileId: row.id });
  return row;
}

/** Worker step: extract, then propose a mapping (tables) or structured drafts (text). */
export async function processSource(id: string) {
  const [f] = await db.select().from(schema.sourceFiles).where(eq(schema.sourceFiles.id, id));
  if (!f) return;
  await db.update(schema.sourceFiles).set({ status: "processing", error: null }).where(eq(schema.sourceFiles.id, id));
  try {
    const obj = await getObject(f.key);
    if (!obj) throw new Error("Stored file is missing.");
    const ex = await extract(obj.body, f.fileType as FileType);
    await db.update(schema.sourceFiles).set({ extracted: ex as object, status: "extracted" }).where(eq(schema.sourceFiles.id, id));
    if (ex.kind === "table" && f.intent !== "narrative") await proposeMapping(f.id, ex, f.intent, f.uploadedBy);
    else await stageNarrative(f.id, ex.kind === "text" ? ex.pages : ex.sheets.map((s) => [s.headers.join(" | "), ...s.rows.map((r) => r.join(" | "))].join("\n")), f.uploadedBy);
  } catch (e) {
    await db.update(schema.sourceFiles).set({ status: "failed", error: (e as Error).message.slice(0, 500) }).where(eq(schema.sourceFiles.id, id));
  }
}

async function proposeMapping(fileId: string, ex: Extract<Extracted, { kind: "table" }>, intent: string, by: string | null) {
  const sheet = ex.sheets[0];
  if (!sheet) return;
  const target = (TABLE_TARGETS as string[]).includes(intent) ? (intent as TableTarget) : guessTarget(sheet.headers).target;
  let mapping = suggestMappingRules(sheet.headers, target), suggestedBy = "rules";
  const ai = await runModel("ingest.mapping", "fast", chatInput(`Map spreadsheet columns to fields for "${target}".
Fields: ${FIELDS[target].map((x) => `${x.key} (${x.label})`).join(", ")}
Columns: ${JSON.stringify(sheet.headers)}
Sample rows: ${JSON.stringify(sheet.rows.slice(0, 3))}
Reply only JSON {"<field key>": "<exact column name>"} for fields you can map.`, 300), { entityType: "source_file", entityId: fileId, requestedBy: by });
  const j = ai.ok && ai.text ? parseJson<Record<string, string>>(ai.text) : null;
  if (j) {
    const valid = Object.fromEntries(Object.entries(j).filter(([k, v]) => FIELDS[target].some((x) => x.key === k) && sheet.headers.includes(v)));
    if (Object.keys(valid).length >= Object.keys(mapping).length) { mapping = { ...mapping, ...valid }; suggestedBy = "ai"; }
  }
  await db.insert(schema.ingestMappings).values({ sourceFileId: fileId, targetType: target, sheet: sheet.name, mapping, suggestedBy })
    .onConflictDoUpdate({ target: schema.ingestMappings.sourceFileId, set: { targetType: target, sheet: sheet.name, mapping, suggestedBy, confirmedBy: null, confirmedAt: null } });
}

async function resolver() {
  const [mdas, sectors, areas, progs, econ, projects, inds, fys] = await Promise.all([
    db.select().from(schema.mdas), db.select().from(schema.sectors), db.select().from(schema.areas), db.select().from(schema.programmes),
    db.select().from(schema.econClasses), db.select({ id: schema.projects.id, code: schema.projects.code, mdaId: schema.projects.mdaId }).from(schema.projects),
    db.select({ id: schema.indicators.id, code: schema.indicators.code, mdaId: schema.indicators.mdaId }).from(schema.indicators), db.select().from(schema.fiscalYears),
  ]);
  const find = <T extends { code: string; name?: string; shortName?: string | null }>(list: T[], v: string) => {
    const t = v.trim().toLowerCase();
    return t ? list.find((x) => x.code.toLowerCase() === t || x.name?.toLowerCase() === t || x.shortName?.toLowerCase() === t) ?? null : null;
  };
  return { mdas, sectors, areas, progs, econ, projects, inds, fys, find };
}

/** Turn mapped rows into review items. Values are resolved to ids where possible; problems are listed per row. */
export async function confirmMapping(actor: Actor, fileId: string, target: TableTarget, mapping: Record<string, string>, sheetName?: string) {
  const [f] = await db.select().from(schema.sourceFiles).where(eq(schema.sourceFiles.id, fileId));
  if (!f) throw new Error("Not found");
  if (!canOn(actor, "ingest.review", { mdaId: f.mdaId })) throw new Error("Not allowed");
  const ex = f.extracted as Extracted | null;
  if (!ex || ex.kind !== "table") throw new Error("No table extracted");
  const sheet = ex.sheets.find((s) => s.name === sheetName) ?? ex.sheets[0];
  await db.insert(schema.ingestMappings).values({ sourceFileId: fileId, targetType: target, sheet: sheet.name, mapping, confirmedBy: actor.id, confirmedAt: new Date() })
    .onConflictDoUpdate({ target: schema.ingestMappings.sourceFileId, set: { targetType: target, sheet: sheet.name, mapping, confirmedBy: actor.id, confirmedAt: new Date() } });
  await db.delete(schema.ingestItems).where(and(eq(schema.ingestItems.sourceFileId, fileId), eq(schema.ingestItems.status, "pending")));
  const R = await resolver();
  const fields = FIELDS[target];
  const idx = Object.fromEntries(Object.entries(mapping).map(([k, h]) => [k, sheet.headers.indexOf(h)]));
  const items: (typeof schema.ingestItems.$inferInsert)[] = [];
  sheet.rows.forEach((row, i) => {
    const raw: Record<string, string> = {};
    for (const fd of fields) raw[fd.key] = idx[fd.key] >= 0 && idx[fd.key] !== undefined ? row[idx[fd.key]] ?? "" : "";
    const errors: string[] = [];
    const payload: Record<string, unknown> = {};
    for (const fd of fields) {
      const v = raw[fd.key];
      if (fd.required && !v) errors.push(`${fd.label} is missing`);
      payload[fd.key] = fd.type === "number" ? parseNumber(v) : fd.type === "date" ? parseDate(v) : v || null;
      if (fd.type === "number" && v && payload[fd.key] == null) errors.push(`${fd.label} "${v}" is not a number`);
      if (fd.type === "date" && v && payload[fd.key] == null) errors.push(`${fd.label} "${v}" is not a date`);
    }
    const ref = (key: string, list: Parameters<typeof R.find>[0], label: string, required = false) => {
      const v = raw[key];
      if (!v) { if (required && !f.mdaId) errors.push(`${label} is missing`); return null; }
      const hit = R.find(list, v);
      if (!hit) errors.push(`${label} "${v}" not found`);
      return (hit as { id: string } | null)?.id ?? null;
    };
    if ("mda" in raw) payload.mdaId = ref("mda", R.mdas, "MDA", true) ?? f.mdaId;
    if ("sector" in raw) payload.sectorId = ref("sector", R.sectors, "Sector");
    if ("area" in raw) payload.areaId = ref("area", R.areas, "Area") ?? f.areaId;
    if ("programme" in raw) payload.programmeId = raw.programme ? (R.progs.find((p) => (p.code.toLowerCase() === raw.programme.toLowerCase() || p.name.toLowerCase() === raw.programme.toLowerCase()) && (!payload.mdaId || p.mdaId === payload.mdaId))?.id ?? null) : null;
    if ("econ" in raw) payload.econClassId = ref("econ", R.econ, "Economic classification");
    if ("project_code" in raw) { const p = R.projects.find((x) => x.code.toLowerCase() === raw.project_code.toLowerCase()); payload.projectId = p?.id ?? null; if (raw.project_code && !p) errors.push(`Project "${raw.project_code}" not found`); }
    if ("indicator_code" in raw) { const x = R.inds.find((y) => y.code.toLowerCase() === raw.indicator_code.toLowerCase()); payload.indicatorId = x?.id ?? null; if (raw.indicator_code && !x) errors.push(`Indicator "${raw.indicator_code}" not found`); }
    if (target === "budget_line") payload.fiscalYearId = f.fiscalYearId ?? R.fys.find((y) => y.isCurrent)?.id ?? null;
    if (target === "indicator_actual") payload.dimension = Object.fromEntries(["sex", "age_group"].filter((k) => raw[k]).map((k) => [k, raw[k]]));
    items.push({ sourceFileId: fileId, targetType: target, payload, errors, sourceRef: `sheet:${sheet.name} row:${i + 2}` });
  });
  if (items.length) await db.insert(schema.ingestItems).values(items);
  await audit({ actorId: actor.id, action: "source_file.map", entityType: "source_file", entityId: fileId, meta: { target, mapping, rows: items.length } });
  return items.length;
}

export interface NarrativeDraft { kind: string; title: string; body: string; page: number; projectCode?: string }

/** Text documents -> draft content items. AI structures them when available; otherwise one draft per page group. */
export async function stageNarrative(fileId: string, pages: string[], by: string | null) {
  const [f] = await db.select().from(schema.sourceFiles).where(eq(schema.sourceFiles.id, fileId));
  const drafts: NarrativeDraft[] = [];
  const full = pages.map((p, i) => `[page ${i + 1}]\n${p}`).join("\n\n").slice(0, 12000);
  const ai = await runModel("ingest.structure", "text", chatInput(`You turn a government document into draft website content. Use only text from the document.
Return only JSON: {"overview": "MDA profile/overview or empty", "overviewPage": n, "programmes": [{"name": "", "description": "", "page": n}], "projectUpdates": [{"projectCode": "" , "title": "", "text": "", "page": n}], "findings": [{"text": "", "page": n}], "recommendations": [{"text": "", "page": n}], "news": [{"title": "", "body": "", "page": n}]}
DOCUMENT:
${full}`, 1500), { entityType: "source_file", entityId: fileId, requestedBy: by });
  const j = ai.ok && ai.text ? parseJson<{ overview?: string; overviewPage?: number; programmes?: { name: string; description: string; page?: number }[]; projectUpdates?: { projectCode?: string; title?: string; text: string; page?: number }[]; findings?: { text: string; page?: number }[]; recommendations?: { text: string; page?: number }[]; news?: { title: string; body: string; page?: number }[] }>(ai.text) : null;
  if (j) {
    if (j.overview) drafts.push({ kind: "mda_profile", title: "MDA overview", body: j.overview, page: j.overviewPage ?? 1 });
    j.programmes?.forEach((p) => drafts.push({ kind: "programme_description", title: p.name, body: p.description, page: p.page ?? 1 }));
    j.projectUpdates?.forEach((p) => drafts.push({ kind: "project_update", title: p.title || "Project update", body: p.text, page: p.page ?? 1, projectCode: p.projectCode }));
    j.findings?.forEach((p) => drafts.push({ kind: "evaluation_finding", title: "Finding", body: p.text, page: p.page ?? 1 }));
    j.recommendations?.forEach((p) => drafts.push({ kind: "recommendation", title: "Recommendation", body: p.text, page: p.page ?? 1 }));
    j.news?.forEach((p) => drafts.push({ kind: "news", title: p.title, body: p.body, page: p.page ?? 1 }));
  }
  if (!drafts.length) {
    // Manual fallback: plain extracted text, one draft per page, kind from the upload's intent.
    const kind = f?.intent === "narrative" || f?.intent === "auto" ? "document_text" : "document_text";
    pages.forEach((p, i) => { if (p.trim()) drafts.push({ kind, title: firstLine(p) || `${f?.filename ?? "Document"} page ${i + 1}`, body: p.trim(), page: i + 1 }); });
  }
  await db.delete(schema.ingestItems).where(and(eq(schema.ingestItems.sourceFileId, fileId), eq(schema.ingestItems.status, "pending")));
  if (drafts.length) await db.insert(schema.ingestItems).values(drafts.map((d) => ({ sourceFileId: fileId, targetType: "content_item", payload: { ...d, mdaId: f?.mdaId ?? null }, sourceRef: `page:${d.page}`, errors: [] })));
  return drafts.length;
}
const firstLine = (t: string) => t.split("\n").map((l) => l.trim()).find((l) => l.length > 3)?.slice(0, 120) ?? "";

export const CONTENT_KINDS = ["mda_profile", "programme_description", "project_update", "evaluation_finding", "recommendation", "news", "page", "document_text"] as const;

/** Approve one review item (with the reviewer's edits): writes a DRAFT record linked to the source. */
export async function approveItem(actor: Actor, itemId: string, edited?: Record<string, unknown>) {
  const [it] = await db.select().from(schema.ingestItems).where(eq(schema.ingestItems.id, itemId));
  if (!it || it.status !== "pending") throw new Error("Item is not pending.");
  const [f] = await db.select().from(schema.sourceFiles).where(eq(schema.sourceFiles.id, it.sourceFileId));
  const p = { ...it.payload, ...(edited ?? {}) } as Record<string, unknown>;
  const mdaId = (p.mdaId as string | null) ?? f?.mdaId ?? null;
  if (!canOn(actor, "ingest.review", { mdaId })) throw new Error("Outside your MDA.");
  const src = { sourceFileId: it.sourceFileId, sourceRef: it.sourceRef };
  const n = (k: string) => (p[k] == null || p[k] === "" ? null : Number(p[k]));
  const str = (k: string) => (p[k] == null || p[k] === "" ? null : String(p[k]));
  let recType = it.targetType, recId: string;
  if (it.targetType === "budget_line") {
    if (!mdaId || !p.fiscalYearId || !str("code") || !str("description")) throw new Error("Code, description, MDA and fiscal year are required.");
    const [dup] = await db.select({ id: schema.budgetLines.id }).from(schema.budgetLines).where(and(eq(schema.budgetLines.fiscalYearId, String(p.fiscalYearId)), eq(schema.budgetLines.code, str("code")!)));
    if (dup) throw new Error(`Budget line ${str("code")} already exists for this fiscal year; edit the code or reject this row.`);
    const [l] = await db.insert(schema.budgetLines).values({ fiscalYearId: String(p.fiscalYearId), mdaId, sectorId: str("sectorId"), programmeId: str("programmeId"), areaId: str("areaId"), econClassId: str("econClassId"), code: str("code")!, description: str("description")!, appropriation: n("appropriation") ?? 0, revised: n("revised"), lifecycle: "draft", ...src }).returning();
    const today = new Date().toISOString().slice(0, 10);
    const { fiscalQuarter } = await import("../budget-math");
    const s = await loadSettings();
    if (n("released")) await db.insert(schema.budgetReleases).values({ budgetLineId: l.id, date: today, quarter: fiscalQuarter(today, s.profile.fiscalYearStartMonth), amount: n("released")!, reference: `Imported ${it.sourceRef}` });
    if (n("spent")) await db.insert(schema.expenditures).values({ budgetLineId: l.id, date: today, quarter: fiscalQuarter(today, s.profile.fiscalYearStartMonth), amount: n("spent")!, reference: `Imported ${it.sourceRef}` });
    recId = l.id;
  } else if (it.targetType === "project") {
    if (!mdaId || !str("code") || !str("title")) throw new Error("Code, title and MDA are required.");
    const [dup] = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.code, str("code")!));
    if (dup) throw new Error(`Project ${str("code")} already exists; edit the code or reject this row.`);
    let contractorId: string | null = null;
    if (str("contractor")) {
      const [c] = await db.select().from(schema.contractors).where(ilike(schema.contractors.name, str("contractor")!));
      contractorId = c?.id ?? (await db.insert(schema.contractors).values({ name: str("contractor")! }).returning())[0].id;
    }
    const status = ["planned", "ongoing", "completed", "suspended", "abandoned"].includes(String(p.status ?? "").toLowerCase()) ? (String(p.status).toLowerCase() as "planned") : "planned";
    const [pr] = await db.insert(schema.projects).values({ code: str("code")!, title: str("title")!, mdaId, sectorId: str("sectorId"), areaId: str("areaId"), contractorId, contractSum: n("contract_sum") ?? 0, startDate: str("start_date"), endDate: str("end_date"), status, physicalProgress: n("progress") ?? 0, lat: n("lat"), lng: n("lng"), lifecycle: "draft", ...src }).returning();
    recId = pr.id;
  } else if (it.targetType === "milestone") {
    if (!p.projectId || !str("title")) throw new Error("Project and title are required.");
    const [m] = await db.insert(schema.milestones).values({ projectId: String(p.projectId), title: str("title")!, weight: n("weight") ?? 1, dueDate: str("due_date"), progress: n("progress") ?? 0, ...src }).returning();
    const { recomputeFromMilestones } = await import("../projects");
    await recomputeFromMilestones(String(p.projectId), actor.id);
    recId = m.id;
  } else if (it.targetType === "payment") {
    if (!p.projectId || !str("certificate_no") || !str("date") || n("amount") == null) throw new Error("Project, certificate, date and amount are required.");
    const [m] = await db.insert(schema.payments).values({ projectId: String(p.projectId), certificateNo: str("certificate_no")!, date: str("date")!, amount: n("amount")!, status: String(p.status ?? "").toLowerCase() === "paid" ? "paid" : "certified", ...src }).returning();
    recId = m.id;
  } else if (it.targetType === "indicator_actual") {
    if (!p.indicatorId || !str("period") || n("value") == null) throw new Error("Indicator, period and value are required.");
    const [a] = await db.insert(schema.indicatorActuals).values({ indicatorId: String(p.indicatorId), period: str("period")!, value: n("value")!, dimension: (p.dimension as Record<string, string>) ?? {}, areaId: str("areaId"), notes: str("notes"), lifecycle: "draft", ...src }).returning();
    recId = a.id;
  } else {
    const kind = String(p.kind ?? "document_text");
    if (kind === "recommendation" && p.evaluationId) {
      const [r] = await db.insert(schema.recommendations).values({ evaluationId: String(p.evaluationId), text: String(p.body ?? ""), responsibleMdaId: mdaId, ...src }).returning();
      recType = "recommendation"; recId = r.id;
    } else {
      let projectId: string | null = str("projectId");
      if (!projectId && p.projectCode) { const [pr] = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.code, String(p.projectCode))); projectId = pr?.id ?? null; }
      const [c] = await db.insert(schema.contentItems).values({ kind: kind === "recommendation" ? "evaluation_finding" : kind, title: String(p.title ?? "Untitled"), body: String(p.body ?? ""), mdaId, projectId, evaluationId: str("evaluationId"), lifecycle: "draft", authorId: actor.id, ...src }).returning();
      recType = "content_item"; recId = c.id;
    }
  }
  await db.update(schema.ingestItems).set({ status: "approved", payload: p, createdRecordType: recType, createdRecordId: recId, reviewedBy: actor.id, reviewedAt: new Date() }).where(eq(schema.ingestItems.id, itemId));
  await audit({ actorId: actor.id, action: "ingest_item.approve", entityType: recType, entityId: recId, after: p, meta: { sourceFileId: it.sourceFileId, sourceRef: it.sourceRef, edited: !!edited } });
  return { type: recType, id: recId };
}

export async function rejectItem(actor: Actor, itemId: string) {
  const [it] = await db.select().from(schema.ingestItems).where(eq(schema.ingestItems.id, itemId));
  if (!it) throw new Error("Not found");
  const [f] = await db.select().from(schema.sourceFiles).where(eq(schema.sourceFiles.id, it.sourceFileId));
  if (!canOn(actor, "ingest.review", { mdaId: (it.payload.mdaId as string) ?? f?.mdaId })) throw new Error("Not allowed");
  await db.update(schema.ingestItems).set({ status: "rejected", reviewedBy: actor.id, reviewedAt: new Date() }).where(eq(schema.ingestItems.id, itemId));
  await audit({ actorId: actor.id, action: "ingest_item.reject", entityType: "ingest_item", entityId: itemId });
}

/* ---------- source visibility ---------- */

export interface SourceLink { visible: boolean; label: string; href: string | null; ref: string | null }

/**
 * How to show a record's source. Public users see a link only for public files; for private files they get
 * "Source: internal document" and no id or link. Internal users in scope always get the link.
 */
export async function sourceLink(fileId: string | null | undefined, ref: string | null | undefined, actor: Actor | null): Promise<SourceLink | null> {
  if (!fileId) return null;
  const [f] = await db.select({ id: schema.sourceFiles.id, filename: schema.sourceFiles.filename, visibility: schema.sourceFiles.visibility, mdaId: schema.sourceFiles.mdaId }).from(schema.sourceFiles).where(eq(schema.sourceFiles.id, fileId));
  if (!f) return null;
  return sourceLinkFor(f, ref ?? null, actor);
}
export function sourceLinkFor(f: { id: string; filename: string; visibility: string; mdaId: string | null }, ref: string | null, actor: Actor | null): SourceLink {
  const internalOk = !!actor && can(actor, "data.read") && inScope(actor, { mdaId: f.mdaId });
  if (internalOk) return { visible: true, label: `${f.filename}${f.visibility === "private" ? " (private)" : ""}`, href: `/sources/${f.id}`, ref };
  if (f.visibility === "public") return { visible: true, label: f.filename, href: `/open-data/sources/${f.id}`, ref };
  return { visible: false, label: "Source: internal document", href: null, ref: null };
}

/** Can this viewer download the file? */
export function canDownloadSource(f: { visibility: string; mdaId: string | null }, actor: Actor | null) {
  if (f.visibility === "public") return true;
  return !!actor && can(actor, "data.read") && inScope(actor, { mdaId: f.mdaId });
}

export async function setSourceVisibility(actor: Actor, fileId: string, visibility: "public" | "private") {
  const [f] = await db.select().from(schema.sourceFiles).where(eq(schema.sourceFiles.id, fileId));
  if (!f) throw new Error("Not found");
  if (!canOn(actor, "ingest.upload", { mdaId: f.mdaId })) throw new Error("Not allowed");
  await db.update(schema.sourceFiles).set({ visibility }).where(eq(schema.sourceFiles.id, fileId));
  await audit({ actorId: actor.id, action: "source_file.visibility", entityType: "source_file", entityId: fileId, before: { visibility: f.visibility }, after: { visibility } });
}
