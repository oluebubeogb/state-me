/**
 * Seeding from a state's seed content file (see content-file.ts): exact budget totals per MDA, a named project
 * list with matched photo sets, news with cover photos, the M&E office, leadership and published M&E reports.
 */
import { randomUUID } from "crypto";
import path from "path";
import { readFile } from "fs/promises";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { putObject } from "@/lib/storage";
import { thumbnail, publicCopy } from "@/lib/images";
import { saveOffice, normaliseOffice } from "@/lib/office";
import { reportSlug } from "@/lib/me-reports";
import { frame } from "./demo-images";
import type { LoadedContent } from "./content-file";

type FY = typeof schema.fiscalYears.$inferSelect;
type Mda = typeof schema.mdas.$inferSelect;
type Prog = typeof schema.programmes.$inferSelect;
type Area = typeof schema.areas.$inferSelect;

/** Budget lines whose totals add up exactly to the published appropriation for each year. */
export async function contentBudget(L: LoadedContent, x: {
  years: FY[]; cur: FY; mdas: Mda[]; progs: Prog[]; top: Area[]; ec: (c: string) => string | null; lineFor: Map<string, string>;
  addFlows: (lineId: string, budget: number, fy: FY, perf: number) => Promise<void>; rand: () => number;
}) {
  const B = L.content.budget!;
  const LOCAL: Record<string, [string, number]> = { MWK: ["Roads and drainage", 0.25], PHCDA: ["Primary health care", 0.3] };
  for (const fy of x.years) {
    const yb = B[fy.label];
    if (!yb) continue;
    for (const m of x.mdas) {
      const spec = yb.mdas[m.code];
      if (!spec) continue;
      const perf = 0.5 + x.rand() * 0.45;
      const p1 = x.progs.find((p) => p.mdaId === m.id && p.code.endsWith("P1"))!;
      const p2 = x.progs.find((p) => p.mdaId === m.id && p.code.endsWith("P2"))!;
      const local = LOCAL[m.code];
      const localTotal = local ? Math.round((spec.capital * local[1]) / 1e6) * 1e6 : 0;
      const rows = [
        { code: `${fy.label}-${m.code}-21`, description: `Personnel cost, ${m.name}`, econClassId: x.ec("21"), programmeId: p1.id, appropriation: spec.personnel, perf: Math.min(1, perf + 0.35) },
        { code: `${fy.label}-${m.code}-22`, description: `Overhead cost, ${m.name}`, econClassId: x.ec("22"), programmeId: p1.id, appropriation: spec.overhead, perf },
        { code: `${fy.label}-${m.code}-23`, description: `Capital programme, ${m.name}`, econClassId: x.ec("23"), programmeId: p2.id, appropriation: spec.capital - localTotal, perf },
      ].filter((r) => r.appropriation > 0);
      for (const { perf: pf, ...r } of rows) {
        const [l] = await db.insert(schema.budgetLines).values({ ...r, fiscalYearId: fy.id, mdaId: m.id, sectorId: m.sectorId, revised: null, lifecycle: "published" }).returning();
        await x.addFlows(l.id, r.appropriation, fy, pf);
        if (fy.id === x.cur.id && r.code.endsWith("-23")) x.lineFor.set(`${m.id}:23`, l.id);
      }
      if (local) {
        // split across the top-level areas with uneven weights; the last area takes the rounding remainder
        const w = x.top.map((_, i) => 0.6 + ((i * 7919 + fy.label.length * 31 + m.code.length) % 10) / 10);
        const sw = w.reduce((a, b) => a + b, 0);
        let left = localTotal;
        for (const [i, a] of x.top.entries()) {
          const amt = i === x.top.length - 1 ? left : Math.round((localTotal * w[i]) / sw / 1e6) * 1e6;
          left -= amt;
          const [l] = await db.insert(schema.budgetLines).values({ code: `${fy.label}-${m.code}-23-${a.code}`, description: `${local[0]}, ${a.name}`, fiscalYearId: fy.id, mdaId: m.id, sectorId: m.sectorId, programmeId: p2.id, econClassId: x.ec("23"), areaId: a.id, appropriation: amt, revised: null, lifecycle: "published" }).returning();
          await x.addFlows(l.id, amt, fy, 0.45 + x.rand() * 0.45);
        }
      }
    }
  }
}

/** Store a picture from the content folder as a public media row (re-framed per use, EXIF-free). */
export async function storePicture(ownerType: string, ownerId: string, name: string, seed: number, caption: string, opts: { uploadedBy?: string | null; width?: number } = {}) {
  const buf = await frame(name, seed, opts.width ?? 1600);
  const key = `${ownerType}/${ownerId}/${randomUUID()}.jpg`;
  await putObject(key, buf, "image/jpeg");
  const tk = key.replace(/\.jpg$/, "-thumb.webp"), pk = key.replace(/\.jpg$/, "-public.webp");
  await putObject(tk, await thumbnail(buf), "image/webp");
  await putObject(pk, await publicCopy(buf), "image/webp");
  const [m] = await db.insert(schema.media).values({ ownerType, ownerId, key, thumbKey: tk, publicKey: pk, contentType: "image/jpeg", filename: `${name}.jpg`, size: buf.length, caption, uploadedBy: opts.uploadedBy ?? null, approved: true }).returning();
  return m;
}

/** A file kept byte-for-byte as supplied (portraits of real people: no resizing, re-encoding or filters). */
export async function storeAsIs(ownerType: string, ownerId: string, file: string, caption: string) {
  const buf = await readFile(file);
  const ext = path.extname(file).toLowerCase();
  const type = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  const key = `${ownerType}/${ownerId}/${randomUUID()}${ext || ".jpg"}`;
  await putObject(key, buf, type);
  const [m] = await db.insert(schema.media).values({ ownerType, ownerId, key, thumbKey: key, publicKey: key, contentType: type, filename: path.basename(file), size: buf.length, caption, approved: true }).returning();
  return m;
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000);

export async function contentNews(L: LoadedContent, x: { authorId: string | null; mdaByCode: Map<string, Mda> }) {
  const C = L.content;
  let n = 0;
  for (const it of C.news ?? []) {
    n++;
    const body = it.source ? `${it.body}\n\nSource: ${it.source}` : it.body;
    const [row] = await db.insert(schema.contentItems).values({ kind: "news", title: it.title, body, mdaId: it.mda ? x.mdaByCode.get(it.mda)?.id ?? null : null, featured: !!it.featured, lifecycle: "published", publishedAt: daysAgo(it.daysAgo), authorId: x.authorId }).returning();
    if (it.cover) {
      const m = await storePicture("content_cover", row.id, it.cover, 7000 + n * 13, it.title);
      await db.update(schema.contentItems).set({ coverMediaId: m.id }).where(eq(schema.contentItems.id, row.id));
    }
  }
  for (const p of C.mdaProfiles ?? []) {
    const m = x.mdaByCode.get(p.mda);
    if (m) await db.insert(schema.contentItems).values({ kind: "mda_profile", title: `About the ${m.name}`, body: p.body, mdaId: m.id, lifecycle: "published", publishedAt: daysAgo(30), authorId: x.authorId });
  }
  for (const p of C.pages ?? []) await db.insert(schema.contentItems).values({ kind: "page", title: p.title, slug: p.slug, body: p.body, lifecycle: "published", publishedAt: daysAgo(60) });
  return n;
}

export async function contentOffice(L: LoadedContent, x: { authorId: string | null; mdaByCode: Map<string, Mda> }) {
  const C = L.content;
  let headPhotoMediaId: string | null = null;
  if (C.office) {
    const { headPhoto, headPhotoAsIs, ...rest } = C.office;
    if (headPhoto) {
      const m = headPhotoAsIs ? await storeAsIs("office", randomUUID(), path.resolve(L.dir, headPhoto), String(rest.headName ?? ""))
        : await storePicture("office", randomUUID(), headPhoto, 1, String(rest.headName ?? ""));
      headPhotoMediaId = m.id;
    }
    await saveOffice(normaliseOffice({ ...rest, headPhotoMediaId }));
  }
  for (const [i, l] of (C.leaders ?? []).entries()) {
    const [row] = await db.insert(schema.leaders).values({ name: l.name, title: l.title, grouping: l.grouping, bio: l.bio ?? null, sortOrder: i + 1, visible: true }).returning();
    if (l.photo) {
      const m = l.photoAsIs ? await storeAsIs("leader", row.id, path.resolve(L.dir, l.photo), l.name) : await storePicture("leader", row.id, l.photo, i, l.name);
      await db.update(schema.leaders).set({ photoMediaId: m.id }).where(eq(schema.leaders.id, row.id));
    }
  }
  const officeName = String(C.office?.name ?? "");
  let r = 0;
  for (const rep of C.reports ?? []) {
    r++;
    const slug = reportSlug({ periodType: rep.periodType, year: rep.year, quarter: rep.quarter, month: rep.month });
    const [row] = await db.insert(schema.meReports).values({
      slug, title: rep.title, periodType: rep.periodType, year: rep.year, quarter: rep.quarter, month: rep.month, summary: rep.summary, body: rep.body,
      highlights: rep.highlights, mdaId: rep.mda ? x.mdaByCode.get(rep.mda)?.id ?? null : null, publisher: officeName || null,
      lifecycle: "published", publishedAt: new Date(rep.publishedAt + "T10:00:00+01:00"), authorId: x.authorId,
    }).returning();
    if (rep.cover) {
      const m = await storePicture("me_report", row.id, rep.cover, 8000 + r * 11, rep.title);
      await db.update(schema.meReports).set({ coverMediaId: m.id }).where(eq(schema.meReports.id, row.id));
    }
  }
  return { leaders: C.leaders?.length ?? 0, reports: r };
}
