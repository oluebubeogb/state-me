/** Standard reports as data tables, rendered to PDF (pdfkit) or Excel (exceljs). Branding from settings. */
import PDFDocument from "pdfkit";
import { pdfSafe } from "./pdf-text";
import ExcelJS from "exceljs";
import sharp from "sharp";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadSettings, type AppSettings } from "./settings";
import { loadLookups, type Lookups } from "./lookups";
import { explore, indicatorSummaries, projectRows } from "./explore";
import { performance, projectRag, financialProgress, fiscalQuarter } from "./budget-math";
import { money, pct, num, fmtDate } from "./format";
import { getObject } from "./storage";
import { appName } from "./profile";
import type { Filters } from "./drill";
import { scopeOf, type Actor } from "./rbac";

export type ReportKey = "budget-performance" | "project-status" | "indicator-progress";
export const REPORTS: Record<ReportKey, string> = { "budget-performance": "Quarterly budget performance", "project-status": "Project status", "indicator-progress": "Indicator progress" };

export interface ReportTable { title: string; subtitle: string; columns: { label: string; width?: number; num?: boolean }[]; rows: (string | number)[][]; totals?: (string | number)[]; narrative?: string | null }

export async function buildReport(key: ReportKey, f: Filters, actor: Actor | null): Promise<ReportTable> {
  const s = await loadSettings();
  const lk = await loadLookups();
  const o = { publicOnly: !actor, base: "internal" as const, actor };
  const fy = lk.fys.find((x) => x.id === f.fy) ?? lk.fys.find((x) => x.isCurrent) ?? lk.fys[lk.fys.length - 1];
  const ff: Filters = { ...f, ...(fy ? { fy: fy.id } : {}) };
  const c = s.profile.currency;
  const narrative = await latestNarrative(key === "budget-performance" ? "budget_quarter" : key === "project-status" ? "project_status" : "executive_brief");
  if (key === "budget-performance") {
    const q = f.quarter ? Number(f.quarter) : fiscalQuarter(new Date(), s.profile.fiscalYearStartMonth);
    const upTo = (x: Filters) => x; // cumulative to the chosen quarter (quarter filter applies to released/spent below)
    const [b, a] = await Promise.all([explore("budget.revised", upTo(without(ff, "quarter")), s, lk, o, "mda"), explore("budget.appropriation", without(ff, "quarter"), s, lk, o, "mda")]);
    const rel = new Map<string, number>(), sp = new Map<string, number>();
    for (let i = 1; i <= q; i++) {
      const [r, e] = await Promise.all([explore("budget.released", { ...without(ff, "quarter"), quarter: String(i) }, s, lk, o, "mda"), explore("budget.spent", { ...without(ff, "quarter"), quarter: String(i) }, s, lk, o, "mda")]);
      r.groups.forEach((g) => rel.set(g.key, (rel.get(g.key) ?? 0) + g.value));
      e.groups.forEach((g) => sp.set(g.key, (sp.get(g.key) ?? 0) + g.value));
    }
    const ap = new Map(a.groups.map((g) => [g.key, g.value]));
    const rows = b.groups.map((g) => {
      const p = performance({ appropriation: ap.get(g.key) ?? 0, revised: g.value, released: rel.get(g.key) ?? 0, spent: sp.get(g.key) ?? 0 });
      return [g.label, money(p.appropriation, c, { compact: false }), money(p.budget, c, { compact: false }), money(p.released, c, { compact: false }), money(p.spent, c, { compact: false }), pct(p.performance, 1), money(p.variance, c, { compact: false })];
    });
    const T = performance({ appropriation: a.total, revised: b.total, released: [...rel.values()].reduce((x, y) => x + y, 0), spent: [...sp.values()].reduce((x, y) => x + y, 0) });
    return {
      title: `${REPORTS[key]}: ${fy?.label ?? ""} to Q${q}`, subtitle: `${s.profile.officialName || s.profile.name}. Figures cumulative to the end of Q${q}. Performance = spent / working budget.`,
      columns: [{ label: "MDA", width: 150 }, { label: "Appropriation", num: true }, { label: "Working budget", num: true }, { label: "Released", num: true }, { label: "Spent", num: true }, { label: "Perf.", num: true, width: 45 }, { label: "Variance", num: true }],
      rows, totals: ["Total", money(T.appropriation, c, { compact: false }), money(T.budget, c, { compact: false }), money(T.released, c, { compact: false }), money(T.spent, c, { compact: false }), pct(T.performance, 1), money(T.variance, c, { compact: false })],
      narrative,
    };
  }
  if (key === "project-status") {
    const sc = actor ? scopeOf(actor) : {};
    const ps = (await projectRows({ publicOnly: !actor })).filter((p) => (!ff.mda || p.mda === ff.mda) && (!sc.mdaId || p.mda === sc.mdaId) && (!sc.areaPath || (p.areaPath ?? "").startsWith(sc.areaPath)));
    const paid = await db.select({ p: schema.payments.projectId, a: schema.payments.amount }).from(schema.payments).where(eq(schema.payments.status, "paid"));
    const pm = new Map<string, number>(); paid.forEach((x) => pm.set(x.p, (pm.get(x.p) ?? 0) + x.a));
    const rows = ps.sort((a, b) => a.code.localeCompare(b.code)).map((p) => [p.code, p.title, lk.byId.get(p.mda)?.name ?? "", p.areaId ? lk.byId.get(p.areaId)?.name ?? "" : "", money(p.contractSum, c), `${Math.round(p.physicalProgress)}%`, `${Math.round(financialProgress(pm.get(p.id) ?? 0, p.contractSum))}%`, p.status, projectRag(p, s.rules).toUpperCase()]);
    return { title: REPORTS[key], subtitle: `${s.profile.officialName || s.profile.name}. ${ps.length} projects. Generated ${fmtDate(new Date(), s.profile.timezone)}.`, columns: [{ label: "Code", width: 55 }, { label: "Project", width: 150 }, { label: "MDA", width: 75 }, { label: "Area", width: 65 }, { label: "Contract", num: true }, { label: "Phys.", num: true, width: 38 }, { label: "Fin.", num: true, width: 38 }, { label: "Status", width: 55 }, { label: "RAG", width: 40 }], rows, narrative };
  }
  const inds = (await indicatorSummaries({ publicOnly: !actor })).filter((i) => !ff.mda || i.indicator.mdaId === ff.mda);
  const rows = inds.map((i) => [i.indicator.code, i.indicator.name, i.indicator.mdaId ? lk.byId.get(i.indicator.mdaId)?.name ?? "" : "", i.indicator.baselineValue == null ? "–" : num(i.indicator.baselineValue, 1), i.period ?? "–", i.target == null ? "–" : num(i.target, 1), i.actual == null ? "–" : num(i.actual, 1), i.achievement == null ? "–" : pct(i.achievement), i.status.replace("_", " ")]);
  return { title: REPORTS[key], subtitle: `${s.profile.planTitle}. Latest approved values against targets.`, columns: [{ label: "Code", width: 50 }, { label: "Indicator", width: 170 }, { label: "MDA", width: 75 }, { label: "Baseline", num: true }, { label: "Period", width: 45 }, { label: "Target", num: true }, { label: "Actual", num: true }, { label: "Achiev.", num: true, width: 45 }, { label: "Status", width: 55 }], rows, narrative };
}
const without = (f: Filters, k: keyof Filters) => { const n = { ...f }; delete n[k]; return n; };

async function latestNarrative(kind: string) {
  const [n] = await db.select().from(schema.narratives).where(and(eq(schema.narratives.kind, kind), eq(schema.narratives.lifecycle, "published"))).orderBy(desc(schema.narratives.updatedAt)).limit(1);
  return n?.body ?? null;
}

async function logoPng(s: AppSettings): Promise<Buffer | null> {
  if (!s.profile.logoKey) return null;
  const o = await getObject(s.profile.logoKey);
  if (!o) return null;
  try { return await sharp(o.body, { density: 200 }).resize(120, 120, { fit: "inside" }).png().toBuffer(); } catch { return null; }
}

export async function renderPdf(t: ReportTable): Promise<Buffer> {
  const s = await loadSettings();
  const logo = await logoPng(s);
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36, info: { Title: t.title, Author: appName(s.profile) } });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(chunks))));
  const brand = s.profile.primaryColor;
  const T = (x: string | number) => pdfSafe(String(x), s.profile.currency);
  t = { ...t, title: T(t.title), subtitle: T(t.subtitle), narrative: t.narrative ? T(t.narrative) : t.narrative, rows: t.rows.map((r) => r.map(T)), totals: t.totals?.map(T), columns: t.columns.map((c) => ({ ...c, label: T(c.label) })) };
  if (logo) doc.image(logo, 36, 30, { width: 44 });
  doc.fillColor(brand).fontSize(16).font("Helvetica-Bold").text(t.title, logo ? 90 : 36, 34);
  doc.fillColor("#444").fontSize(9).font("Helvetica").text(t.subtitle, logo ? 90 : 36, 56);
  doc.moveTo(36, 80).lineTo(806, 80).strokeColor(brand).lineWidth(2).stroke();
  let y = 92;
  if (t.narrative) { doc.fillColor("#222").fontSize(9).text(t.narrative, 36, y, { width: 770 }); y = doc.y + 10; }
  const total = 770;
  const fixed = t.columns.reduce((a, c) => a + (c.width ?? 0), 0);
  const flex = t.columns.filter((c) => !c.width).length;
  const widths = t.columns.map((c) => c.width ?? (total - fixed) / Math.max(1, flex));
  const row = (cells: (string | number)[], bold = false, fill?: string) => {
    const h = Math.max(16, ...cells.map((c, i) => doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8).heightOfString(String(c), { width: widths[i] - 6 }) + 6));
    if (y + h > 560) { doc.addPage(); y = 36; }
    if (fill) doc.rect(36, y, total, h).fill(fill);
    let x = 36;
    cells.forEach((c, i) => { doc.fillColor(bold && fill === brand ? "#fff" : "#111").font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8).text(String(c), x + 3, y + 3, { width: widths[i] - 6, align: t.columns[i].num ? "right" : "left" }); x += widths[i]; });
    y += h;
  };
  row(t.columns.map((c) => c.label), true, brand);
  t.rows.forEach((r, i) => row(r, false, i % 2 ? "#f5f5f5" : undefined));
  if (t.totals) row(t.totals, true, "#e8e8e8");
  doc.fontSize(7).fillColor("#777").text(`${appName(s.profile)} · generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`, 36, 570);
  doc.end();
  return done;
}

export async function renderXlsx(t: ReportTable): Promise<Buffer> {
  const s = await loadSettings();
  const wb = new ExcelJS.Workbook();
  wb.creator = appName(s.profile);
  const ws = wb.addWorksheet(t.title.slice(0, 31).replace(/[:\\/?*[\]]/g, " "));
  ws.addRow([t.title]).font = { bold: true, size: 14 };
  ws.addRow([t.subtitle]);
  if (t.narrative) ws.addRow([t.narrative]);
  ws.addRow([]);
  const h = ws.addRow(t.columns.map((c) => c.label));
  h.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h.eachCell((cell) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + s.profile.primaryColor.slice(1).toUpperCase() } }; });
  t.rows.forEach((r) => ws.addRow(r));
  if (t.totals) ws.addRow(t.totals).font = { bold: true };
  ws.columns.forEach((col, i) => { col.width = Math.min(60, Math.max(10, (t.columns[i]?.width ?? 90) / 5)); });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Plain workbook from rows (open-data downloads). */
export async function rowsToXlsx(sheet: string, header: string[], rows: unknown[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheet.slice(0, 31));
  ws.addRow(header).font = { bold: true };
  rows.forEach((r) => ws.addRow(r as ExcelJS.CellValue[]));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export type { Lookups };
