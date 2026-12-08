/** Design preview data: real demo figures from the database where cheap, static demo stories otherwise. */
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/page";
import { explore, measureTotal, type FactOpts } from "@/lib/explore";
import { toQuery, type Filters } from "@/lib/drill";

export const IMG = {
  roadBefore: "/design-preview/road-before.webp", roadDuring: "/design-preview/road-during.webp", roadAfter: "/design-preview/road-after.webp",
  borehole: "/design-preview/hero-borehole.webp", trader: "/design-preview/voice-trader.webp", clinic: "/design-preview/clinic-after.webp",
  school: "/design-preview/school-after.webp", officer: "/design-preview/field-officer.webp",
};

export async function previewData(mode: "public" | "internal") {
  const { s, lk, money } = await pageCtx();
  const o: FactOpts = mode === "public" ? { publicOnly: true, base: "public" } : { publicOnly: false, base: "internal" };
  const fy = lk.fys.find((y) => y.isCurrent) ?? lk.fys.at(-1);
  const f: Filters = fy ? { fy: fy.id } : {};
  const [budget, released, spent, nProj, contract, paid, nRep, nInd] = await Promise.all([
    measureTotal("budget.revised", f, s, lk, o), measureTotal("budget.released", f, s, lk, o), measureTotal("budget.spent", f, s, lk, o),
    measureTotal("projects.count", {}, s, lk, o), measureTotal("projects.contract", {}, s, lk, o), measureTotal("projects.paid", {}, s, lk, o),
    measureTotal("reports.count", {}, s, lk, o), measureTotal("indicators.count", {}, s, lk, o),
  ]);
  const [relQ, spQ, rag, indSt, byMdaB, byMdaS, byArea] = await Promise.all([
    explore("budget.released", f, s, lk, o, "quarter"), explore("budget.spent", f, s, lk, o, "quarter"),
    explore("projects.count", {}, s, lk, o, "rag"), explore("indicators.count", {}, s, lk, o, "status"),
    explore("budget.revised", f, s, lk, o, "mda"), explore("budget.spent", f, s, lk, o, "mda"), explore("projects.count", {}, s, lk, o, "area"),
  ]);
  const base = mode === "public" ? "/open-data/explore" : "/explore";
  const q = (m: string, x: Filters = {}, by?: string) => `${base}/${m}${toQuery(x, { by })}`;
  const spentBy = new Map(byMdaS.groups.map((g) => [g.key, g.value]));
  const mdaPerf = byMdaB.groups.map((g) => ({ id: g.key, name: g.label, budget: g.value, spent: spentBy.get(g.key) ?? 0, pct: g.value ? ((spentBy.get(g.key) ?? 0) / g.value) * 100 : 0 })).sort((a, b) => b.pct - a.pct);
  const lgas = lk.areas.filter((a) => a.level === 0);
  const quarters = [1, 2, 3, 4].map((n) => ({ q: `Q${n}`, released: relQ.groups.find((g) => g.key === String(n))?.value ?? 0, spent: spQ.groups.find((g) => g.key === String(n))?.value ?? 0 }));
  const ragN = (k: string) => rag.groups.find((g) => g.key === k)?.value ?? 0;
  const indN = (k: string) => indSt.groups.find((g) => g.key === k)?.value ?? 0;
  return { s, lk, money, fy, f, q, budget, released, spent, nProj, contract, paid, nRep, nInd, quarters, ragN, indN, mdaPerf, lgas, byArea: byArea.groups };
}

/** Per 100 units of currency: "₦58 of every ₦100" (symbol from settings). */
export function perHundred(part: number, whole: number, symbol: string) {
  const n = whole ? Math.round((part / whole) * 100) : 0;
  return `${symbol}${n} of every ${symbol}100`;
}

export async function previewProject(code = "PRJ-005") {
  const [p] = await db.select({ p: schema.projects, mda: schema.mdas, area: schema.areas }).from(schema.projects)
    .innerJoin(schema.mdas, eq(schema.mdas.id, schema.projects.mdaId)).leftJoin(schema.areas, eq(schema.areas.id, schema.projects.areaId)).where(eq(schema.projects.code, code));
  if (!p) return null;
  const pays = await db.select().from(schema.payments).where(eq(schema.payments.projectId, p.p.id));
  const ms = await db.select().from(schema.milestones).where(eq(schema.milestones.projectId, p.p.id)).orderBy(schema.milestones.sortOrder);
  const chain: string[] = [];
  const lkAreas = await db.select().from(schema.areas);
  const byId = new Map(lkAreas.map((a) => [a.id, a]));
  (p.area?.path ?? "").split("/").filter(Boolean).forEach((id) => { const a = byId.get(id); if (a) chain.push(a.name); });
  const paid = pays.reduce((a, x) => a + Number(x.amount), 0);
  return { ...p, paid, milestones: ms, chain, lga: chain[0] ?? "", ward: chain[1] ?? "" };
}

export interface PreviewStory { slug: string; kind: string; kindLabel: string; title: string; dek: string; img: string; minutes: number; place: string; }
export function previewStories(lgaNames: string[]): PreviewStory[] {
  const L = (i: number) => lgaNames[i % Math.max(1, lgaNames.length)] ?? "";
  return [
    { slug: "road", kind: "before_after", kindLabel: "Before & after", title: "The road that brought the market back", dek: "Two rainy seasons of mud cut traders off from customers. A rebuilt township road changed the morning commute and the evening takings.", img: IMG.roadAfter, minutes: 4, place: L(0) },
    { slug: "water", kind: "impact", kindLabel: "Impact story", title: "Water at the doorstep", dek: "A solar borehole replaced a forty-minute walk to a shrinking stream.", img: IMG.borehole, minutes: 3, place: L(1) },
    { slug: "clinic", kind: "voice", kindLabel: "Beneficiary voice", title: "A clinic that stays open after dark", dek: "“Now I can bring my baby at night and there is light and a nurse.”", img: IMG.clinic, minutes: 2, place: L(2) },
    { slug: "school", kind: "field_visit", kindLabel: "Field visit", title: "Off the floor and into desks", dek: "An M&E officer returns to a classroom she first photographed with a leaking roof.", img: IMG.school, minutes: 3, place: L(3) },
  ];
}
