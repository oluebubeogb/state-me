/**
 * Seed data generator. It reads geography, MDAs and sectors from whatever state config was loaded. When the
 * config ships seed content (budget totals, named projects, stories, news, reports), that is used; anything it
 * leaves out is generated around the config's own places and MDAs.
 */
import { randomBytes, randomUUID } from "crypto";
import sharp from "sharp";
import PDFDocument from "pdfkit";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { hashPassword } from "@/lib/auth";
import { putObject } from "@/lib/storage";
import { fiscalQuarter, milestoneProgress } from "@/lib/budget-math";
import { loadSettings } from "@/lib/settings";
import { dHash, thumbnail, publicCopy } from "@/lib/images";
import { demoVisitPhoto, setPhoto } from "./demo-images";
import type { LoadedContent, ImageSet, SeedProject } from "./content-file";
import { contentBudget } from "./content-seed";
import { scanAnomalies } from "@/lib/anomalies";
import { buildFacts } from "@/lib/narratives";
import { trackingCode } from "@/lib/citizen";
import { toCsv } from "@/lib/csv";

function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20261206);
const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
const between = (a: number, b: number) => a + R() * (b - a);
const round = (n: number, to = 1000) => Math.round(n / to) * to;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400_000);

const TEMPLATES: Record<string, string[]> = {
  INF: ["Construction of {c} – {w} link road", "Rehabilitation of {w} township roads", "Bridge and culvert works at {c}"],
  HLT: ["Renovation of Primary Health Centre, {c}", "Equipping of maternity ward, {c}", "Construction of staff quarters, {w} health post"],
  EDU: ["Construction of 6-classroom block, {c}", "Rehabilitation of Junior Secondary School, {c}", "Solar power and ICT lab, {w} school"],
  AGR: ["Farm access roads and storage, {w}", "Irrigation scheme, {c}", "Agro-processing hub, {c}"],
  WAS: ["Solar-powered borehole, {c}", "Rural water scheme extension, {w}", "Public toilets and wash points, {c} market"],
  ENV: ["Erosion control works, {c}", "Drainage channel, {w}", "Tree planting and buffer zone, {c}"],
  SOC: ["Skills acquisition centre, {c}", "Women's market stalls, {w}", "Community hall, {c}"],
  GOV: ["Digitisation of records registry", "Secretariat annex refurbishment", "Revenue office, {w}"],
};
const MILESTONES = ["Mobilisation and site clearing", "Substructure / earthworks", "Superstructure / main works", "Finishing and handover"];
const CONTRACTORS = ["Brightline Builders Ltd", "Crestway Engineering Co.", "Harbor & Field Construction", "Meridian Works Ltd", "Northstar Civil Ltd", "Oakridge Projects Ltd", "Pinnacle Infra Services", "Silverleaf Contractors", "Trident Building Co.", "Unity Waterworks Ltd"];
const FIRST = ["Ada", "Bala", "Chidi", "Dami", "Efe", "Funmi", "Garba", "Hauwa", "Ike", "Jumoke", "Kemi", "Lami", "Musa", "Ngozi", "Obi", "Sade", "Tunde", "Uche", "Yemi", "Zainab"];

async function photo(label: string, hue: number, seed: number) {
  const r2 = rng(seed);
  const blocks = Array.from({ length: 7 }, () => `<rect x="${Math.round(r2() * 560)}" y="${Math.round(200 + r2() * 160)}" width="${Math.round(40 + r2() * 160)}" height="${Math.round(30 + r2() * 120)}" fill="hsl(${(hue + r2() * 40) % 360},35%,${35 + r2() * 30}%)"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(205,60%,${70 + r2() * 15}%)"/><stop offset="1" stop-color="hsl(205,40%,92%)"/></linearGradient></defs><rect width="800" height="600" fill="url(#s)"/><rect y="380" width="800" height="220" fill="hsl(${30 + r2() * 20},35%,${40 + r2() * 15}%)"/>${blocks}<rect x="0" y="540" width="800" height="60" fill="rgba(0,0,0,.45)"/><text x="20" y="580" font-family="Arial" font-size="26" fill="#fff">${label.replace(/&/g, "&amp;").replace(/</g, "")}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();
}

function pdfBuffer(title: string, paragraphs: string[]): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 56 });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(chunks))));
  doc.fontSize(18).font("Helvetica-Bold").text(title).moveDown();
  paragraphs.forEach((p, i) => { if (i === 3) doc.addPage(); doc.fontSize(11).font("Helvetica").text(p).moveDown(); });
  doc.end();
  return done;
}

export async function wipeData() {
  await db.execute(sql`TRUNCATE search_docs, me_reports, leaders, stories, ingest_items, ingest_mappings, source_files, narratives, anomalies, ai_suggestions, ai_jobs, report_updates, citizen_reports, recommendations, evaluations, indicator_actuals, indicator_targets, indicators, result_nodes, content_items, media, site_visits, payments, milestones, projects, contractors, expenditures, budget_releases, budget_lines, programmes, sessions, audit_log RESTART IDENTITY CASCADE`);
  await db.execute(sql`DELETE FROM users`);
  await db.execute(sql`DELETE FROM settings WHERE key IN ('office', 'imagery')`);
}

export async function seedDemo(opts: { password?: string; content?: LoadedContent | null } = {}) {
  const L = opts.content ?? null;
  const C = L?.content ?? null;
  const s = await loadSettings();
  const fsm = s.profile.fiscalYearStartMonth;
  const [mdas, sectors, areas, econ, fys] = await Promise.all([db.select().from(schema.mdas), db.select().from(schema.sectors), db.select().from(schema.areas), db.select().from(schema.econClasses), db.select().from(schema.fiscalYears)]);
  if (!mdas.length || !areas.length || !fys.length) throw new Error("Load a state config first (npm run seed:config).");
  const today = new Date();
  const fyCur = fys.find((f) => f.isCurrent) ?? fys[fys.length - 1];
  const fyPrev = fys.filter((f) => f.id !== fyCur.id).sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? null;
  const top = areas.filter((a) => a.level === 0);
  const wards = areas.filter((a) => a.level === 1);
  const comms = areas.filter((a) => a.level === 2);
  const sectorCode = new Map(sectors.map((x) => [x.id, x.code]));

  /* users */
  const password = opts.password ?? randomBytes(9).toString("base64url");
  const ph = await hashPassword(password);
  const works = mdas.find((m) => sectorCode.get(m.sectorId ?? "") === "INF") ?? mdas[0];
  const health = mdas.find((m) => sectorCode.get(m.sectorId ?? "") === "HLT") ?? mdas[1] ?? mdas[0];
  const userRows = [
    { username: "admin", displayName: "System Administrator", role: "super_admin" as const },
    { username: "me.director", displayName: "Director, M&E", role: "me_directorate" as const },
    { username: "me.analyst", displayName: "M&E Analyst", role: "me_directorate" as const },
    { username: "mda.works", displayName: `Planning Officer, ${works.shortName ?? works.name}`, role: "mda_officer" as const, mdaId: works.id },
    { username: "mda.health", displayName: `Planning Officer, ${health.shortName ?? health.name}`, role: "mda_officer" as const, mdaId: health.id },
    { username: "field.officer", displayName: "Field Monitoring Officer", role: "field_officer" as const, mdaId: works.id },
    { username: "lga.officer", displayName: `${s.areaLevels[0].label} M&E Officer, ${top[0].name}`, role: "lga_officer" as const, areaId: top[0].id },
    { username: "viewer", displayName: "Executive Office Viewer", role: "viewer" as const },
  ];
  const users = await db.insert(schema.users).values(userRows.map((u) => ({ ...u, passwordHash: ph, email: `${u.username}@example.invalid` }))).returning();
  const U = Object.fromEntries(users.map((u) => [u.username, u]));

  /* programmes & budget lines */
  const progs: (typeof schema.programmes.$inferSelect)[] = [];
  for (const m of mdas) {
    const names = ["Service delivery and operations", "Capital development programme"];
    for (const [i, n] of names.entries()) progs.push((await db.insert(schema.programmes).values({ mdaId: m.id, code: `${m.code}-P${i + 1}`, name: n, description: `${n} of the ${m.name}.` }).returning())[0]);
  }
  const ec = (code: string) => econ.find((e) => e.code === code)?.id ?? econ[0]?.id ?? null;
  const lineFor = new Map<string, string>();
  const addFlows = async (lineId: string, budget: number, fy: typeof fyCur, perfTarget: number) => {
    const start = new Date(fy.startDate + "T00:00:00Z");
    const qMax = fy.id === fyCur.id ? fiscalQuarter(today, fsm) : 4;
    for (let q = 1; q <= qMax; q++) {
      const partial = fy.id === fyCur.id && q === qMax ? 0.55 : 1;
      const rel = round((budget / 4) * between(0.6, 1.05) * perfTarget * partial);
      const date = iso(addDays(start, (q - 1) * 91 + 20 + Math.floor(R() * 40)));
      await db.insert(schema.budgetReleases).values({ budgetLineId: lineId, date, quarter: fiscalQuarter(date, fsm), amount: rel, reference: `REL/${fy.label}/Q${q}` });
      const spent = round(rel * between(0.65, 0.98));
      const d2 = iso(addDays(new Date(date + "T00:00:00Z"), 10 + Math.floor(R() * 25)));
      if (new Date(d2) < today) await db.insert(schema.expenditures).values({ budgetLineId: lineId, date: d2, quarter: fiscalQuarter(d2, fsm), amount: spent, reference: `PV/${fy.label}/${q}` });
    }
  };
  if (C?.budget) await contentBudget(L!, { years: [fyPrev, fyCur].filter(Boolean) as (typeof fyCur)[], cur: fyCur, mdas, progs, top, ec, lineFor, addFlows, rand: R });
  else for (const fy of [fyPrev, fyCur].filter(Boolean) as (typeof fyCur)[]) {
    for (const m of mdas) {
      const scale = between(0.6, 1.6);
      const perf = between(0.45, 1.0);
      const p1 = progs.find((p) => p.mdaId === m.id && p.code.endsWith("P1"))!;
      const p2 = progs.find((p) => p.mdaId === m.id && p.code.endsWith("P2"))!;
      const rows = [
        { code: `${fy.label}-${m.code}-21`, description: `Personnel cost, ${m.shortName ?? m.name}`, econClassId: ec("21"), programmeId: p1.id, appropriation: round(scale * 1.2e9, 1e6) },
        { code: `${fy.label}-${m.code}-22`, description: `Overhead cost, ${m.shortName ?? m.name}`, econClassId: ec("22"), programmeId: p1.id, appropriation: round(scale * 4.5e8, 1e6) },
        { code: `${fy.label}-${m.code}-23`, description: `Capital programme, ${m.shortName ?? m.name}`, econClassId: ec("23"), programmeId: p2.id, appropriation: round(scale * 2.5e9, 1e6) },
      ];
      for (const r of rows) {
        const revised = R() < 0.3 ? round(r.appropriation * between(0.85, 1.15), 1e6) : null;
        const [l] = await db.insert(schema.budgetLines).values({ ...r, fiscalYearId: fy.id, mdaId: m.id, sectorId: m.sectorId, revised, lifecycle: "published" }).returning();
        await addFlows(l.id, revised ?? r.appropriation, fy, r.code.endsWith("-21") ? Math.min(1, perf + 0.35) : perf);
        if (fy.id === fyCur.id) lineFor.set(`${m.id}:23`, l.id);
      }
    }
  }

  /* area-located capital lines, so the budget can be broken down by place */
  const areaMdas = [works, health].filter((m, i, a) => a.indexOf(m) === i);
  if (!C?.budget) for (const fy of [fyPrev, fyCur].filter(Boolean) as (typeof fyCur)[]) {
    for (const [ai, a] of top.entries()) {
      const m = areaMdas[ai % areaMdas.length];
      const p2 = progs.find((p) => p.mdaId === m.id && p.code.endsWith("P2"))!;
      const appropriation = round(between(2.5e8, 9e8), 1e6);
      const [l] = await db.insert(schema.budgetLines).values({ code: `${fy.label}-${m.code}-23-${a.code}`, description: `${m === works ? "Roads and drainage" : "Primary health care"}, ${a.name}`, fiscalYearId: fy.id, mdaId: m.id, sectorId: m.sectorId, programmeId: p2.id, econClassId: ec("23"), areaId: a.id, appropriation, revised: null, lifecycle: "published" }).returning();
      await addFlows(l.id, appropriation, fy, between(0.4, 0.95));
    }
  }

  /* contractors */
  const contractorNames = C?.contractors?.length ? C.contractors : CONTRACTORS;
  const contractors = await db.insert(schema.contractors).values(contractorNames.map((n, i) => ({ name: n, regNo: `RC-${100200 + i * 37}`, phone: C ? null : `+000 800 ${String(1000 + i * 77).padStart(4, "0")}` }))).returning();

  /* projects */
  const projects: (typeof schema.projects.$inferSelect)[] = [];
  const setFor = new Map<string, ImageSet | null>();
  const visitsFor = new Map<string, number>();
  type Plan = { m: typeof mdas[number]; c: typeof areas[number]; title: string; description: string; status: "planned" | "ongoing" | "completed" | "suspended" | "abandoned"; progress: number; start: Date; end: Date; sum: number; contractor: string | null; lifecycle: "draft" | "in_review" | "published"; stalled: boolean; cp?: SeedProject };
  const plans: Plan[] = [];
  if (C?.projects?.length) {
    const byCode = new Map(mdas.map((m) => [m.code, m]));
    for (const cp of C.projects) {
      const m = byCode.get(cp.mda) ?? works;
      const c = areas.find((a) => a.code === cp.area) ?? top[0];
      const start = addDays(today, -cp.startDaysAgo), end = addDays(start, cp.durationDays);
      const stalled = !!cp.stalled || cp.status === "suspended" || cp.status === "abandoned";
      plans.push({ m, c, title: cp.title, description: cp.description, status: cp.status, progress: cp.progress, start, end, sum: cp.sum, contractor: cp.status === "planned" ? null : cp.contractor ?? null, lifecycle: cp.lifecycle ?? "published", stalled, cp });
    }
  } else {
    let g = 0;
    const statusPlan = ["ongoing", "ongoing", "ongoing", "ongoing", "completed", "ongoing", "planned", "ongoing", "suspended", "ongoing", "completed", "abandoned"];
    for (const m of mdas) {
      const code = sectorCode.get(m.sectorId ?? "") ?? "GOV";
      const count = code === "GOV" ? 1 : code === "INF" ? 6 : 3;
      for (let i = 0; i < count; i++) {
        g++;
        const ward = pick(wards.length ? wards : top);
        const comm = comms.filter((c) => c.parentId === ward.id);
        const c = comm.length ? pick(comm) : ward;
        const title = pick(TEMPLATES[code] ?? TEMPLATES.GOV).replace("{c}", c.name).replace("{w}", ward.name);
        const status = statusPlan[g % statusPlan.length] as Plan["status"];
        const start = addDays(today, -Math.floor(between(60, 620)));
        const end = addDays(start, Math.floor(between(240, 720)));
        const sum = round(between(4e7, code === "INF" ? 2.4e9 : 6e8), 1e5);
        const elapsed = Math.max(0, Math.min(1, (today.getTime() - start.getTime()) / (end.getTime() - start.getTime())));
        let progress = status === "completed" ? 100 : status === "planned" ? 0 : Math.round(Math.max(3, Math.min(97, elapsed * 100 * between(0.45, 1.15))));
        if (status === "abandoned") progress = Math.round(between(10, 35));
        const stalled = status !== "completed" && (g % 7 === 3 || status === "abandoned");
        const lifecycle = g % 13 === 5 ? "in_review" : g % 17 === 8 ? "draft" : "published";
        plans.push({ m, c, title, description: `${title}. Implemented by the ${m.name} under the ${s.profile.planTitle}.`, status, progress, start, end, sum, contractor: null, lifecycle, stalled });
      }
    }
  }
  let n = 0;
  for (const pl of plans) {
    n++;
    const { m, c, title, status, progress, start, end, sum, stalled } = pl;
    const lastProgressAt = status === "planned" ? null : status === "completed" && !pl.cp ? addDays(today, -Math.floor(between(5, 60))) : addDays(today, -(stalled ? Math.floor(between(130, 260)) : Math.floor(between(5, 60))));
    const contractorId = status === "planned" ? null : (pl.contractor ? contractors.find((x) => x.name === pl.contractor)?.id : undefined) ?? pick(contractors).id;
    const [p] = await db.insert(schema.projects).values({
      code: pl.cp?.code ?? `PRJ-${String(n).padStart(3, "0")}`, title, description: pl.description,
      mdaId: m.id, sectorId: m.sectorId, areaId: c.id, fiscalYearId: fyCur.id, budgetLineId: lineFor.get(`${m.id}:23`) ?? null,
      contractorId, lat: (c.lat ?? 0) + between(-0.01, 0.01), lng: (c.lng ?? 0) + between(-0.01, 0.01),
      contractSum: sum, startDate: iso(start), endDate: iso(end), status: status === "ongoing" && progress >= 100 ? "completed" : status,
      physicalProgress: progress, lastProgressAt, lifecycle: pl.lifecycle,
    }).returning();
    projects.push(p);
    if (pl.cp) { setFor.set(p.id, pl.cp.images ? C?.imageSets?.[pl.cp.images] ?? null : null); if (pl.cp.visits) visitsFor.set(p.id, pl.cp.visits); }
      // milestones consistent with progress
      let remaining = progress;
      const ms = MILESTONES.map((t, k) => { const w = [10, 25, 45, 20][k]; const share = Math.max(0, Math.min(100, (remaining / w) * 100)); remaining = Math.max(0, remaining - w); return { projectId: p.id, title: t, weight: w, progress: Math.round(share), dueDate: iso(addDays(start, Math.floor(((end.getTime() - start.getTime()) / 86400_000) * ((k + 1) / 4)))), sortOrder: k, completedAt: share >= 100 ? iso(addDays(start, 30 * (k + 1))) : null }; });
      await db.insert(schema.milestones).values(ms);
      void milestoneProgress;
      // payments: mostly in line with progress; a few run ahead (anomaly demo)
      if (status !== "planned") {
        const ahead = n % 6 === 2 && (!pl.cp || status === "ongoing");
        const finTarget = Math.min(100, ahead ? progress + between(35, 55) : progress * between(0.6, 1.0));
        const certs = Math.max(1, Math.round(finTarget / 25));
        for (let k = 0; k < certs; k++) {
          const d = addDays(start, Math.floor(((today.getTime() - start.getTime()) / 86400_000) * ((k + 1) / (certs + 0.5))));
          await db.insert(schema.payments).values({ projectId: p.id, certificateNo: `IPC-${p.code.slice(4)}-${k + 1}`, date: iso(d), amount: round((sum * finTarget) / 100 / certs, 1000), status: k === certs - 1 && R() < 0.4 ? "certified" : "paid" });
          if (p.budgetLineId) await db.insert(schema.expenditures).values({ budgetLineId: p.budgetLineId, projectId: p.id, date: iso(d), quarter: fiscalQuarter(iso(d), fsm), amount: 0, description: `Contractor payment ${p.code}`, reference: `IPC-${p.code.slice(4)}-${k + 1}` }).then(() => undefined);
        }
      }
  }
  await db.delete(schema.expenditures).where(eq(schema.expenditures.amount, 0));

  /* site visits with photos */
  const reusable = await photo("Site photo", 25, 999);
  let visitCount = 0;
  for (const [i, p] of projects.entries()) {
    if (p.status === "planned") continue;
    const visits = visitsFor.get(p.id) ?? (C && p.status === "completed" ? 2 + (i % 2) : 1 + (i % 3));
    const set = setFor.get(p.id);
    for (let k = 0; k < visits; k++) {
      const latest = k === visits - 1;
      const when = latest ? (p.lastProgressAt ?? addDays(today, -10)) : addDays(p.lastProgressAt ?? today, -60 * (visits - k));
      const prog = latest ? p.physicalProgress : Math.max(0, Math.round(p.physicalProgress * ((k + 1) / (visits + 0.5))));
      const far = i === 4 && latest && !C;
      const status = latest && i % 4 === 1 ? "submitted" : "verified";
      const [v] = await db.insert(schema.siteVisits).values({
        projectId: p.id, officerId: (i % 2 ? U["field.officer"] : U["lga.officer"]).id, clientId: randomUUID(), visitedAt: when,
        lat: (p.lat ?? 0) + (far ? 0.08 : between(-0.0008, 0.0008)), lng: (p.lng ?? 0) + (far ? 0.06 : between(-0.0008, 0.0008)), accuracyM: Math.round(between(4, 25)),
        physicalProgress: prog, observations: pick(["Work in progress; crew of 12 on site.", "Materials on site; formwork ongoing.", "Contractor present, quality acceptable.", "Slow progress; few workers on site.", "Site quiet; no workers seen on the day of visit."]),
        issues: prog < 30 ? "Pace below schedule; request revised work plan." : null, rating: prog > 60 ? "good" : prog > 30 ? "fair" : "poor",
        status, verifiedBy: status === "verified" ? U["me.analyst"].id : null, verifiedAt: status === "verified" ? addDays(when, 2) : null,
      }).returning();
      visitCount++;
      const nPhotos = latest ? 2 : 1;
      for (let j = 0; j < nPhotos; j++) {
        const reuse = !C && i === 7 && latest && j === 1;
        // Photos of the works at the visit's stage (a matched before / during / after set of one subject); falls back to a drawn placeholder.
        const stage0 = visits === 1 ? (prog >= 60 ? "after" : "during") : k === 0 ? "before" : latest && prog >= 60 ? "after" : "during";
        const demo: { buf: Buffer; caption: string; stage?: "before" | "during" | "after" } | null = reuse ? null : C ? (set ? await setPhoto(set, stage0, i * 100 + k * 10 + j) : null) : await demoVisitPhoto(sectorCode.get(p.sectorId ?? "") ?? "GOV", stage0, i * 100 + k * 10 + j, j);
        const stage = demo?.stage ?? stage0;
        if (C && !demo) continue;
        const buf = reuse ? reusable : demo?.buf ?? await photo(`${p.code} · visit ${k + 1}`, (i * 37) % 360, i * 100 + k * 10 + j);
        const key = `visits/${v.id}/${randomUUID()}.jpg`;
        await putObject(key, buf, "image/jpeg");
        const tk = key.replace(/\.jpg$/, "-thumb.webp");
        await putObject(tk, await thumbnail(buf), "image/webp");
        const pk = key.replace(/\.jpg$/, "-public.webp");
        await putObject(pk, await publicCopy(buf), "image/webp");
        await db.insert(schema.media).values({ ownerType: "site_visit", ownerId: v.id, key, thumbKey: tk, publicKey: pk, contentType: "image/jpeg", filename: `photo-${j + 1}.jpg`, size: buf.length, lat: v.lat, lng: v.lng, takenAt: when, phash: await dHash(buf), uploadedBy: v.officerId, caption: demo?.caption ?? null, stage: demo ? stage : null, approved: status === "verified" });
      }
      if (!C && i === 2 && k === 0) {
        const key = `visits/${v.id}/${randomUUID()}.jpg`;
        await putObject(key, reusable, "image/jpeg");
        await db.insert(schema.media).values({ ownerType: "site_visit", ownerId: v.id, key, contentType: "image/jpeg", filename: "older.jpg", size: reusable.length, lat: v.lat, lng: v.lng, takenAt: when, phash: await dHash(reusable), uploadedBy: v.officerId });
      }
    }
  }

  /* results framework */
  const goalsDef = [
    { t: "Inclusive economic growth", sec: ["AGR", "SOC"] }, { t: "Human capital development", sec: ["HLT", "EDU"] },
    { t: "Infrastructure and environment", sec: ["INF", "WAS", "ENV"] }, { t: "Governance and accountability", sec: ["GOV"] },
  ];
  const IND: Record<string, { name: string; unit: string; dir: string; base: number; t25: number; t26: number; a25: number; a26: number | null; dis?: string[]; source?: string }[]> = C?.indicators ?? {
    AGR: [{ name: "Farmers reached with improved inputs", unit: "farmers", dir: "increase", base: 12000, t25: 18000, t26: 26000, a25: 17100, a26: 19800, dis: ["sex"] }],
    SOC: [{ name: "Women and youth completing skills training", unit: "people", dir: "increase", base: 800, t25: 1500, t26: 2400, a25: 1320, a26: 1110, dis: ["sex"] }],
    HLT: [{ name: "Births attended by skilled health personnel", unit: "%", dir: "increase", base: 41, t25: 48, t26: 55, a25: 47, a26: 50 }, { name: "Under-5 children fully immunised", unit: "%", dir: "increase", base: 58, t25: 65, t26: 72, a25: 61, a26: null }],
    EDU: [{ name: "Net primary school enrolment", unit: "%", dir: "increase", base: 63, t25: 68, t26: 74, a25: 67, a26: 71, dis: ["sex"] }, { name: "Pupil-to-classroom ratio", unit: "pupils", dir: "decrease", base: 72, t25: 65, t26: 58, a25: 69, a26: 66 }],
    INF: [{ name: "Rural roads in good condition", unit: "km", dir: "increase", base: 410, t25: 480, t26: 560, a25: 455, a26: 470 }],
    WAS: [{ name: "Households with access to safe water", unit: "%", dir: "increase", base: 52, t25: 57, t26: 63, a25: 56.5, a26: 60 }],
    ENV: [{ name: "Erosion sites under control", unit: "sites", dir: "increase", base: 6, t25: 10, t26: 15, a25: 7, a26: 8 }],
    GOV: [{ name: "MDAs publishing quarterly budget reports", unit: "MDAs", dir: "increase", base: 3, t25: 6, t26: mdas.length, a25: 6, a26: 8 }, { name: "Average days to process contractor payments", unit: "days", dir: "decrease", base: 75, t25: 60, t26: 45, a25: 58, a26: 52 }],
  };
  const y1 = fyPrev?.label ?? "Y1", y2 = fyCur.label;
  let gi = 0, ii = 0;
  const indicatorRows: (typeof schema.indicators.$inferSelect)[] = [];
  for (const g of goalsDef) {
    gi++;
    const [goal] = await db.insert(schema.resultNodes).values({ level: "goal", code: `G${gi}`, title: g.t, sortOrder: gi }).returning();
    let oi = 0;
    for (const sc of g.sec) {
      const sector = sectors.find((x) => x.code === sc);
      const mda = mdas.find((m) => m.sectorId === sector?.id);
      if (!sector || !mda) continue;
      oi++;
      const [out] = await db.insert(schema.resultNodes).values({ level: "outcome", parentId: goal.id, code: `G${gi}.${oi}`, title: `Improved ${sector.name.toLowerCase()} outcomes`, sectorId: sector.id, mdaId: mda.id, sortOrder: oi }).returning();
      const [op] = await db.insert(schema.resultNodes).values({ level: "output", parentId: out.id, code: `G${gi}.${oi}.1`, title: `${sector.name} services and assets delivered`, sectorId: sector.id, mdaId: mda.id }).returning();
      for (const d of IND[sc] ?? []) {
        ii++;
        const [ind] = await db.insert(schema.indicators).values({ resultNodeId: op.id, mdaId: mda.id, code: `IND-${String(ii).padStart(2, "0")}`, name: d.name, unit: d.unit, direction: d.dir, baselineValue: d.base, baselinePeriod: String(Number(y1) - 1 || "baseline"), frequency: "annual", disaggregations: d.dis ?? [], dataSource: d.source ?? `${mda.shortName ?? mda.name} administrative records` }).returning();
        indicatorRows.push(ind);
        await db.insert(schema.indicatorTargets).values([{ indicatorId: ind.id, period: y1, value: d.t25 }, { indicatorId: ind.id, period: y2, value: d.t26 }]);
        const pubBase = { submittedBy: U["mda.works"].id, submittedAt: addDays(today, -200), verifiedBy: U["me.analyst"].id, verifiedAt: addDays(today, -190), approvedBy: U["me.director"].id, approvedAt: addDays(today, -185) };
        await db.insert(schema.indicatorActuals).values({ indicatorId: ind.id, period: y1, value: d.a25, lifecycle: "published", notes: "Annual return", ...pubBase });
        if (d.dis?.includes("sex")) {
          const f = Math.round(d.a25 * 0.52 * 10) / 10;
          await db.insert(schema.indicatorActuals).values([{ indicatorId: ind.id, period: y1, value: f, dimension: { sex: "female" }, lifecycle: "published", ...pubBase }, { indicatorId: ind.id, period: y1, value: Math.round((d.a25 - f) * 10) / 10, dimension: { sex: "male" }, lifecycle: "published", ...pubBase }]);
        }
        if (d.a26 != null) {
          const state = ii % 5 === 0 ? "in_review" : ii % 7 === 0 ? "draft" : "published";
          await db.insert(schema.indicatorActuals).values({ indicatorId: ind.id, period: y2, value: d.a26, lifecycle: state, notes: "Mid-year administrative data",
            submittedBy: state !== "draft" ? U[mda.id === health.id ? "mda.health" : "mda.works"].id : null, submittedAt: state !== "draft" ? addDays(today, -20) : null,
            verifiedBy: state === "published" ? U["me.analyst"].id : null, verifiedAt: state === "published" ? addDays(today, -15) : null,
            approvedBy: state === "published" ? U["me.director"].id : null, approvedAt: state === "published" ? addDays(today, -12) : null });
        }
      }
    }
  }

  /* evaluations */
  const evals = C?.evaluations ? C.evaluations.map((e) => ({ ...e, mda: e.mda ? mdas.find((m) => m.code === e.mda)?.id ?? null : null })) : [
    { title: `Mid-term review of the ${s.profile.planTitle}`, kind: "mid-term", stage: "fieldwork", mda: null },
    { title: "Process evaluation: primary health centre renovations", kind: "process", stage: "completed", mda: health.id },
    { title: "Impact evaluation: rural access roads", kind: "impact", stage: "tor", mda: works.id },
  ];
  for (const [i, e] of evals.entries()) {
    const [ev] = await db.insert(schema.evaluations).values({ title: e.title, kind: e.kind, stage: e.stage, mdaId: e.mda, plannedStart: iso(addDays(today, -120 + i * 60)), plannedEnd: iso(addDays(today, 30 + i * 90)), tor: "Purpose: assess relevance, effectiveness, efficiency and sustainability. Methods: document review, site visits, key informant interviews and household survey. Deliverables: inception report, draft and final report.", findings: e.stage === "completed" ? ("findings" in e && e.findings) || "Renovated facilities recorded more antenatal visits, but equipment delivery lagged civil works by four months in half of the sites, and two facilities lacked a reliable water supply." : null, lifecycle: e.stage === "completed" ? "published" : "draft" }).returning();
    if (e.stage === "completed") {
      await db.insert(schema.recommendations).values([
        { evaluationId: ev.id, text: "Procure equipment in the same contract package as civil works.", responsibleMdaId: health.id, response: "accepted", action: "Combined lots in the next procurement plan.", dueDate: iso(addDays(today, 60)), status: "in_progress" },
        { evaluationId: ev.id, text: "Include a borehole in every facility renovation without piped water.", responsibleMdaId: health.id, response: "partially", action: "Coordinate with the water supply ministry on priority sites.", dueDate: iso(addDays(today, 120)), status: "open" },
        { evaluationId: ev.id, text: "Publish facility-level progress quarterly.", responsibleMdaId: health.id, response: "accepted", action: "Added to the open data portal.", dueDate: iso(addDays(today, -10)), status: "done" },
      ]);
    }
  }

  /* citizen reports */
  const cats = s.citizenCategories;
  const texts = [
    ["Road work stopped", "The contractor left the site three months ago and the road is now worse than before. Please help."],
    ["Borehole not working", "The new borehole stopped pumping water two weeks after it was commissioned. Women walk far for water again."],
    ["Clinic has no nurse at night", "The health centre is closed at night and pregnant women have nowhere to go in an emergency."],
    ["Classroom roof leaking", "The roof of the new classroom block leaks when it rains, the pupils sit in water."],
    ["Drainage blocked", "Refuse has blocked the new drainage channel and the street floods every time it rains."],
    ["Good job on the bridge", "The new culvert has made it possible for traders to reach the market in the rainy season. Thank you."],
    ["Ruwa ba ya zuwa", "Ruwa ba ya zuwa a wannan unguwa tun da aka gyara famfo. Akwai matsala da hanya kuma."],
    ["Poor quality blocks used", "We noticed the contractor is using poor quality blocks for the school building, they break easily."],
  ];
  const reports: { id: string }[] = [];
  const NAMES = C ? ["Chinedu O.", "Ngozi A.", "Emeka U.", "Adaeze K.", "Obinna N.", "Chiamaka E.", "Ikenna M.", "Uchenna I.", "Nkechi O.", "Kelechi A."] : null;
  for (const [i, cr] of (C?.citizenReports ?? []).entries()) {
    const p = cr.project ? projects.find((x) => x.code === cr.project) ?? null : null;
    const area = p ? areas.find((a) => a.id === p.areaId)! : areas.find((a) => a.code === cr.area) ?? top[0];
    const status = cr.status as typeof schema.citizenReports.$inferInsert.status & string;
    const mda = status === "new" || status === "triaged" ? null : p?.mdaId ?? null;
    const cat = cats.find((c) => c.toLowerCase() === cr.category.toLowerCase()) ?? cats[cats.length - 1];
    const created = addDays(today, -(3 + ((i * 11) % 90)));
    const [r] = await db.insert(schema.citizenReports).values({
      trackingCode: trackingCode(), category: cat, projectId: p?.id ?? null, mdaId: mda, sectorId: p?.sectorId ?? null, areaId: area.id,
      title: cr.title, description: cr.description, language: cr.language ?? "en", lat: area.lat, lng: area.lng,
      reporterName: i % 2 === 0 ? NAMES![i % NAMES!.length] : null, phone: null, wantsFollowUp: i % 3 === 0, urgency: cr.urgency ?? "normal", status,
      moderation: status === "new" ? "pending" : "approved", createdAt: created, assignedAt: mda ? addDays(created, 4) : null, resolvedAt: status === "resolved" || status === "closed" ? addDays(created, 12) : null,
    }).returning();
    reports.push(r);
    await db.insert(schema.reportUpdates).values({ reportId: r.id, status: "new", note: "Report received. It will be reviewed by the M&E team.", isPublic: true, createdAt: r.createdAt });
    const mdaName = mdas.find((m) => m.id === mda)?.name;
    if (mdaName) await db.insert(schema.reportUpdates).values({ reportId: r.id, status: "assigned", note: `Your report has been passed to the ${mdaName}.`, isPublic: true, actorId: U["me.analyst"].id, createdAt: addDays(created, 4) });
    if (status === "resolved" || status === "closed") await db.insert(schema.reportUpdates).values({ reportId: r.id, status: "resolved", note: "The issue has been checked and fixed. Thank you for reporting.", isPublic: true, actorId: U["mda.works"].id, createdAt: addDays(created, 12) });
  }
  for (let i = 0; i < (C?.citizenReports ? 0 : 26); i++) {
    const p = i % 3 === 0 ? pick(projects.filter((x) => x.lifecycle === "published")) : null;
    const [t, d] = texts[i % texts.length];
    const area = p ? areas.find((a) => a.id === p.areaId)! : pick(comms.length ? comms : areas);
    const status = pick(["new", "new", "triaged", "assigned", "assigned", "in_progress", "resolved", "closed"]);
    const mda = status === "new" || status === "triaged" ? null : p?.mdaId ?? pick(mdas).id;
    const [r] = await db.insert(schema.citizenReports).values({
      trackingCode: trackingCode(), category: p ? pick(cats.slice(0, 3)) : pick(cats), projectId: p?.id ?? null, mdaId: mda, sectorId: p?.sectorId ?? null, areaId: area.id,
      title: t, description: d, language: i % texts.length === 6 ? "ha" : "en", lat: area.lat, lng: area.lng,
      reporterName: R() < 0.5 ? `${pick(FIRST)} ${pick(["A.", "B.", "O.", "M."])}` : null, phone: R() < 0.3 ? "+000 700 000 0000" : null,
      wantsFollowUp: R() < 0.3, urgency: i % 9 === 0 ? "high" : "normal", status, moderation: status === "new" ? "pending" : "approved",
      createdAt: addDays(today, -Math.floor(between(1, 120))), assignedAt: mda ? addDays(today, -10) : null, resolvedAt: status === "resolved" ? addDays(today, -3) : null,
    }).returning();
    reports.push(r);
    await db.insert(schema.reportUpdates).values({ reportId: r.id, status: "new", note: "Report received. It will be reviewed by the M&E team.", isPublic: true, createdAt: r.createdAt });
    if (mda) await db.insert(schema.reportUpdates).values({ reportId: r.id, status: "assigned", note: `Your report has been passed to ${mdas.find((m) => m.id === mda)?.name}.`, isPublic: true, actorId: U["me.analyst"].id });
    if (status === "resolved") await db.insert(schema.reportUpdates).values({ reportId: r.id, status: "resolved", note: "The contractor has been recalled and the issue fixed. Thank you for reporting.", isPublic: true, actorId: U["mda.works"].id });
  }
  await db.insert(schema.citizenReports).values({ trackingCode: trackingCode(), category: cats[cats.length - 1], title: "WIN BIG NOW!!!", description: "click here http://spam.example http://spam.example casino bonus", moderation: "spam", status: "rejected" });

  /* source files: one public CSV and one private PDF with derived content */
  const csvRows = [["code", "title", "mda", "lga", "contractor", "contract_sum", "start_date", "end_date", "status", "progress"]];
  const tc = top.slice(0, 3);
  tc.forEach((a, i) => csvRows.push([`PRJ-IMP-${i + 1}`, `Market stalls and access road, ${a.name}`, works.code, a.code, contractorNames[i % contractorNames.length], String(round(between(8e7, 3e8), 1e5)), iso(addDays(today, -40)), iso(addDays(today, 300)), "ongoing", String(5 + i * 3)]));
  csvRows.push(["PRJ-IMP-4", "Rehabilitation of motor park", "UNKNOWN-MDA", tc[0].code, "", "abc", "", "", "planned", ""]);
  const csvBuf = Buffer.from(toCsv(csvRows));
  const { createHash } = await import("crypto");
  const csvKey = `sources/seed/projects-pipeline.csv`;
  await putObject(csvKey, csvBuf, "text/csv");
  const [csvSrc] = await db.insert(schema.sourceFiles).values({ filename: "projects-pipeline.csv", key: csvKey, contentType: "text/csv", fileType: "csv", size: csvBuf.length, sha256: createHash("sha256").update(csvBuf).digest("hex"), visibility: "public", mdaId: works.id, intent: "project", status: "queued", uploadedBy: U["mda.works"].id }).returning();
  const pdf = await pdfBuffer("Quarterly progress memo (internal)", [
    `To: Director, ${s.profile.meUnitName}. From: Planning, Research and Statistics, ${health.name}.`,
    "Overview: the ministry continued the renovation of primary health centres and the distribution of delivery kits. Staffing remains the main constraint at night.",
    "Programme update: the maternal health programme continued midwife training and the supply of delivery kits to facilities.",
    "Finding: equipment deliveries lagged civil works at several renovated centres.",
    "Recommendation: package equipment procurement with civil works in future contracts.",
    "News: new maternity ward opened to the public this month, with 24-hour midwife cover.",
  ]);
  const pdfKey = `sources/seed/health-memo.pdf`;
  await putObject(pdfKey, pdf, "application/pdf");
  const [pdfSrc] = await db.insert(schema.sourceFiles).values({ filename: "health-quarterly-memo.pdf", key: pdfKey, contentType: "application/pdf", fileType: "pdf", size: pdf.length, sha256: createHash("sha256").update(pdf).digest("hex"), visibility: "private", mdaId: health.id, intent: "narrative", status: "queued", uploadedBy: U["mda.health"].id }).returning();
  await db.insert(schema.contentItems).values([
    { kind: "news", title: "New maternity ward opens with 24-hour midwife cover", body: "A new maternity ward has opened to the public, with midwives on duty day and night. Midwife training and the supply of delivery kits to health facilities continue.", mdaId: health.id, lifecycle: "published", publishedAt: addDays(today, -5), authorId: U["me.director"].id, sourceFileId: pdfSrc.id, sourceRef: "page:2" },
  ]);
  if (!C) await db.insert(schema.contentItems).values([
    { kind: "mda_profile", title: `About the ${health.name}`, body: `The ${health.name} leads primary and secondary health services, disease control and health financing across the state.`, mdaId: health.id, lifecycle: "published", publishedAt: addDays(today, -30), authorId: U["me.director"].id },
    { kind: "mda_profile", title: `About the ${works.name}`, body: `The ${works.name} plans, builds and maintains roads, bridges and public buildings.`, mdaId: works.id, lifecycle: "published", publishedAt: addDays(today, -30), authorId: U["me.director"].id },
    { kind: "news", title: "Quarterly budget performance report published", body: "The latest quarterly budget performance report is now on the open data portal, with figures for every MDA.", lifecycle: "published", publishedAt: addDays(today, -9), authorId: U["me.director"].id },
    { kind: "page", title: "About this portal", slug: "about", body: `This portal is run by the ${s.profile.meUnitName}. It publishes approved budget, project and results data and lets citizens report on services.`, lifecycle: "published", publishedAt: addDays(today, -60) },
  ]);

  if (C) { const { contentNews } = await import("./content-seed"); await contentNews(L!, { authorId: U["me.director"].id, mdaByCode: new Map(mdas.map((m) => [m.code, m])) }); }

  return { password, users: users.length, projects: projects.length, visits: visitCount, indicators: indicatorRows.length, reports: reports.length, sources: [csvSrc.id, pdfSrc.id] };
}

export async function finishDemo(sourceIds: string[]) {
  const { processSource } = await import("@/lib/ingest/pipeline");
  for (const id of sourceIds) await processSource(id);
  await scanAnomalies();
  // Photo checks for every visit and triage suggestions for new reports (rules only unless an AI key is set).
  const { checkVisit, suggestTriage } = await import("@/lib/ai/features");
  for (const v of await db.select({ id: schema.siteVisits.id }).from(schema.siteVisits)) await checkVisit(v.id);
  for (const r of await db.select({ id: schema.citizenReports.id }).from(schema.citizenReports).where(eq(schema.citizenReports.status, "new"))) await suggestTriage(r.id);
  const s = await loadSettings();
  const fys = await db.select().from(schema.fiscalYears);
  const cur = fys.find((f) => f.isCurrent) ?? fys[fys.length - 1];
  const q = fiscalQuarter(new Date(), s.profile.fiscalYearStartMonth);
  const { text } = await buildFacts("budget_quarter", `${cur.label}-Q${q}`);
  const [admin] = await db.select().from(schema.users).where(eq(schema.users.username, "me.director"));
  await db.insert(schema.narratives).values({ kind: "budget_quarter", period: `${cur.label}-Q${q}`, body: text, source: "rules", lifecycle: "published", authorId: admin?.id, approvedBy: admin?.id });
  const b = await buildFacts("executive_brief", `${cur.label}-Q${q}`);
  await db.insert(schema.narratives).values({ kind: "executive_brief", period: `${cur.label}-Q${q}`, body: b.text, source: "rules", lifecycle: "draft", authorId: admin?.id });
}
