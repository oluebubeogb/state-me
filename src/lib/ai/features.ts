/**
 * AI-assisted features. Each one runs rules first (always available) and adds a Replicate opinion when a
 * token and model are configured. Results are stored as suggestions; a person accepts or rejects them.
 */
import { and, desc, eq, ne, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadSettings } from "../settings";
import { runModel, parseJson, chatInput } from "./replicate";
import { findDuplicate } from "../citizen";
import { spamScore, haversineM } from "../text-sim";
import { hamming } from "../images";
import { getObject } from "../storage";

export async function saveSuggestion(kind: string, entityType: string, entityId: string, payload: object, source: "rules" | "ai") {
  await db.update(schema.aiSuggestions).set({ status: "rejected" }).where(and(eq(schema.aiSuggestions.kind, kind), eq(schema.aiSuggestions.entityId, entityId), eq(schema.aiSuggestions.status, "pending")));
  const [s] = await db.insert(schema.aiSuggestions).values({ kind, entityType, entityId, payload, source }).returning();
  return s;
}

/* ---------- 1. citizen report triage ---------- */

const URGENT = /\b(collapse[ds]?|collapsing|fire|death|died|dead|flood(ing|ed)?|outbreak|cholera|emergency|danger(ous)?|injur(ed|y)|electrocut\w*|burst)\b/i;
/** Very rough language hint for the main local languages; AI does the real detection and translation. */
const LANG_HINTS: [string, RegExp][] = [
  ["ha", /\b(da|ba|mun|sun|wannan|akwai|ruwa|hanya|asibiti|makaranta)\b/gi],
  ["yo", /\b(ati|ni|ko|wa|omi|ona|ile-iwe|ile iwosan|ti|won)\b/gi],
  ["ig", /\b(na|nke|anyi|ha|mmiri|uzo|ulo akwukwo|ulo ogwu|adighi)\b/gi],
];
export function guessLanguage(text: string) {
  const words = text.split(/\s+/).length || 1;
  let best = { lang: "en", score: 0 };
  for (const [lang, re] of LANG_HINTS) { const n = (text.match(re) ?? []).length / words; if (n > best.score) best = { lang, score: n }; }
  return best.score > 0.15 ? best.lang : "en";
}

export interface TriagePayload {
  category: string | null; sectorId: string | null; mdaId: string | null; urgency: "high" | "normal" | "low";
  duplicateOf: string | null; spam: boolean; abuse: boolean; language: string; english: string | null; reasons: string[];
}

export async function suggestTriage(reportId: string, requestedBy?: string | null) {
  const [r] = await db.select().from(schema.citizenReports).where(eq(schema.citizenReports.id, reportId));
  if (!r) return null;
  const s = await loadSettings();
  const [sectors, mdas] = await Promise.all([db.select().from(schema.sectors), db.select().from(schema.mdas)]);
  const text = `${r.title}\n${r.description}`;
  const reasons: string[] = [];
  // Rules: category & sector from words shared with configured names.
  const lower = text.toLowerCase();
  const sector = sectors.find((x) => x.name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3).some((w) => lower.includes(w))) ?? null;
  let projectMda: string | null = null;
  if (r.projectId) { const [p] = await db.select({ mdaId: schema.projects.mdaId, sectorId: schema.projects.sectorId }).from(schema.projects).where(eq(schema.projects.id, r.projectId)); projectMda = p?.mdaId ?? null; if (p) reasons.push("Linked project decides the MDA"); }
  const mda = projectMda ?? (sector ? mdas.find((m) => m.sectorId === sector.id)?.id ?? null : null);
  const payload: TriagePayload = {
    category: s.citizenCategories.find((c) => c.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3).some((w) => lower.includes(w))) ?? r.category,
    sectorId: sector?.id ?? r.sectorId, mdaId: mda,
    urgency: URGENT.test(text) ? "high" : "normal",
    duplicateOf: r.duplicateOf ?? (await findDuplicate({ title: r.title, description: r.description, projectId: r.projectId ?? undefined, areaId: r.areaId ?? undefined, lat: r.lat ?? undefined, lng: r.lng ?? undefined }).then((d) => (d === r.id ? null : d))),
    spam: spamScore(text) >= 0.6, abuse: false, language: guessLanguage(text), english: null, reasons,
  };
  if (payload.urgency === "high") reasons.push("Safety words found");
  let source: "rules" | "ai" = "rules";
  const prompt = `You triage citizen reports for a state government monitoring and evaluation office.
Categories: ${s.citizenCategories.join(" | ")}
Sectors (code: name): ${sectors.map((x) => `${x.code}: ${x.name}`).join("; ")}
MDAs (code: name): ${mdas.map((x) => `${x.code}: ${x.name}`).join("; ")}
Report (may be in a local language):
"""${text.slice(0, 2500)}"""
Reply with only JSON: {"category": one of the categories, "sector": sector code, "mda": MDA code, "urgency": "high"|"normal"|"low", "spam": bool, "abuse": bool, "language": ISO 639-1 code, "english": English translation if not English else null, "reason": short reason}`;
  const ai = await runModel("report.triage", "text", chatInput(prompt, 500), { entityType: "citizen_report", entityId: r.id, requestedBy });
  if (ai.ok && ai.text) {
    const j = parseJson<{ category?: string; sector?: string; mda?: string; urgency?: string; spam?: boolean; abuse?: boolean; language?: string; english?: string | null; reason?: string }>(ai.text);
    if (j) {
      source = "ai";
      if (j.category && s.citizenCategories.includes(j.category)) payload.category = j.category;
      const sec = sectors.find((x) => x.code === j.sector); if (sec) payload.sectorId = sec.id;
      const m = mdas.find((x) => x.code === j.mda); if (m && !projectMda) payload.mdaId = m.id;
      if (j.urgency === "high" || j.urgency === "low" || j.urgency === "normal") payload.urgency = j.urgency;
      payload.spam = payload.spam || !!j.spam; payload.abuse = !!j.abuse;
      if (j.language) payload.language = j.language;
      if (j.english && payload.language !== "en") payload.english = j.english;
      if (j.reason) reasons.push(`AI: ${j.reason}`);
    }
  }
  return saveSuggestion("report.triage", "citizen_report", r.id, payload, source);
}

/* ---------- 2. site-visit photo checks ---------- */

export interface PhotoCheck { mediaId: string; caption: string | null; reusedFrom: string | null; distanceM: number | null; farFromSite: boolean; oldPhoto: boolean; matchesProject: boolean | null }
export interface VisitCheckPayload { photos: PhotoCheck[]; progressFlags: string[]; summary: string }

export async function checkVisit(visitId: string, requestedBy?: string | null) {
  const [v] = await db.select().from(schema.siteVisits).where(eq(schema.siteVisits.id, visitId));
  if (!v) return null;
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, v.projectId));
  const photos = await db.select().from(schema.media).where(and(eq(schema.media.ownerType, "site_visit"), eq(schema.media.ownerId, visitId)));
  const others = await db.select({ id: schema.media.id, ownerId: schema.media.ownerId, phash: schema.media.phash }).from(schema.media).where(and(isNotNull(schema.media.phash), ne(schema.media.ownerId, visitId)));
  const out: PhotoCheck[] = [];
  let usedAi = false;
  for (const ph of photos) {
    const reused = ph.phash ? others.find((o) => o.phash && hamming(o.phash, ph.phash!) <= 5) : null;
    const lat = ph.lat ?? v.lat, lng = ph.lng ?? v.lng;
    const distanceM = p.lat != null && p.lng != null && lat != null && lng != null ? Math.round(haversineM({ lat, lng }, { lat: p.lat, lng: p.lng })) : null;
    const oldPhoto = !!ph.takenAt && v.visitedAt.getTime() - ph.takenAt.getTime() > 30 * 86400_000;
    let caption = ph.caption ?? null, matches: boolean | null = null;
    const obj = await getObject(ph.thumbKey ?? ph.key);
    if (obj) {
      const img = `data:${obj.contentType};base64,${obj.body.toString("base64")}`;
      const cap = await runModel("visit.caption", "vision", { image: img, prompt: "Describe what this construction or project site photo shows in one sentence.", max_tokens: 120 }, { entityType: "media", entityId: ph.id, requestedBy });
      if (cap.ok && cap.text) {
        usedAi = true;
        caption = cap.text.trim();
        const judge = await runModel("visit.match", "fast", chatInput(`Project: "${p.title}". ${p.description ?? ""}\nPhoto description: "${caption}"\nDoes the photo plausibly show this project? Reply only JSON {"match": true|false}`, 60), { entityType: "media", entityId: ph.id, requestedBy });
        const j = judge.ok && judge.text ? parseJson<{ match?: boolean }>(judge.text) : null;
        if (j && typeof j.match === "boolean") matches = j.match;
      }
    }
    out.push({ mediaId: ph.id, caption, reusedFrom: reused?.ownerId ?? null, distanceM, farFromSite: distanceM != null && distanceM > 1000, oldPhoto, matchesProject: matches });
  }
  const flags: string[] = [];
  const prev = await db.select().from(schema.siteVisits).where(and(eq(schema.siteVisits.projectId, v.projectId), eq(schema.siteVisits.status, "verified"), ne(schema.siteVisits.id, v.id))).orderBy(desc(schema.siteVisits.visitedAt)).limit(1);
  if (v.physicalProgress != null && prev[0]?.physicalProgress != null) {
    const jump = v.physicalProgress - prev[0].physicalProgress;
    const days = (v.visitedAt.getTime() - prev[0].visitedAt.getTime()) / 86400_000;
    if (jump < 0) flags.push(`Claimed progress (${v.physicalProgress}%) is lower than the last verified visit (${prev[0].physicalProgress}%).`);
    if (jump > 40 && days < 45) flags.push(`Progress jumped ${Math.round(jump)} points in ${Math.round(days)} days.`);
  }
  const paid = (await db.select({ a: schema.payments.amount }).from(schema.payments).where(and(eq(schema.payments.projectId, p.id), eq(schema.payments.status, "paid")))).reduce((s, x) => s + x.a, 0);
  const fin = p.contractSum > 0 ? (paid / p.contractSum) * 100 : 0;
  if (v.physicalProgress != null && fin - v.physicalProgress > 25) flags.push(`Payments are at ${Math.round(fin)}% of the contract but the visit reports ${v.physicalProgress}% physical progress.`);
  if (v.accuracyM != null && v.accuracyM > 200) flags.push(`GPS accuracy was poor (±${Math.round(v.accuracyM)} m).`);
  if (!photos.length) flags.push("No photos attached.");
  const bad = out.filter((x) => x.reusedFrom || x.farFromSite || x.oldPhoto || x.matchesProject === false).length;
  const payload: VisitCheckPayload = { photos: out, progressFlags: flags, summary: bad || flags.length ? `${bad} photo(s) and ${flags.length} progress point(s) need a look.` : "No problems found." };
  return saveSuggestion("visit.check", "site_visit", v.id, payload, usedAi ? "ai" : "rules");
}
