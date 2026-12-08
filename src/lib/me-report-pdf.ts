/** PDF for a periodic M&E report: the uploaded file when there is one, otherwise rendered from the report body. */
import PDFDocument from "pdfkit";
import sharp from "sharp";
import { getObject } from "./storage";
import { loadSettings } from "./settings";
import { appName } from "./profile";
import { periodLong, type MeReport } from "./me-reports";
import { pdfSafe } from "./pdf-text";

export async function reportPdf(r: MeReport, opts: { mdaName?: string | null; officeName?: string | null } = {}): Promise<{ body: Buffer; filename: string }> {
  const filename = r.fileName || `${r.slug}.pdf`;
  if (r.fileKey) { const o = await getObject(r.fileKey); if (o) return { body: o.body, filename }; }
  const s = await loadSettings();
  const T = (x: string) => pdfSafe(x, s.profile.currency);
  let logo: Buffer | null = null;
  if (s.profile.logoKey) { const o = await getObject(s.profile.logoKey); if (o) logo = await sharp(o.body, { density: 200 }).resize(120, 120, { fit: "inside" }).png().toBuffer().catch(() => null); }
  const doc = new PDFDocument({ size: "A4", margin: 56, info: { Title: T(r.title), Author: T(r.publisher || opts.officeName || appName(s.profile)) } });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(chunks))));
  const brand = s.profile.primaryColor || "#1F6F5C";
  doc.rect(0, 0, doc.page.width, 150).fill(brand);
  if (logo) doc.image(logo, 56, 40, { width: 52 });
  doc.fillColor("#ffffff").font("Helvetica").fontSize(10).text(T(`${s.profile.officialName || s.profile.name} · ${r.publisher || opts.officeName || s.profile.meUnitName}`), logo ? 122 : 56, 46, { width: 400 });
  doc.font("Helvetica-Bold").fontSize(20).text(T(r.title), logo ? 122 : 56, 64, { width: 420 });
  doc.font("Helvetica").fontSize(10).fillColor("#ffffffcc").text(T(periodLong(r, s.profile.fiscalYearStartMonth) + (opts.mdaName ? ` · ${opts.mdaName}` : "")), logo ? 122 : 56, doc.y + 4);
  doc.y = 176; doc.x = 56;
  if (r.summary) { doc.fillColor("#222").font("Helvetica-Bold").fontSize(12).text("Summary"); doc.moveDown(0.3); doc.font("Helvetica").fontSize(10.5).fillColor("#333").text(T(r.summary), { lineGap: 2 }); doc.moveDown(); }
  if (r.highlights.length) {
    doc.fillColor("#222").font("Helvetica-Bold").fontSize(12).text("Highlights"); doc.moveDown(0.3);
    for (const h of r.highlights) { doc.font("Helvetica-Bold").fontSize(10.5).fillColor(brand).text(T(h.value), { continued: true }).font("Helvetica").fillColor("#333").text(T(`  ${h.label}${h.note ? ` (${h.note})` : ""}`)); }
    doc.moveDown();
  }
  for (const block of r.body.split(/\n{2,}/)) {
    const b = block.trim(); if (!b) continue;
    if (b.startsWith("## ")) { doc.moveDown(0.4); doc.font("Helvetica-Bold").fontSize(12.5).fillColor("#222").text(T(b.slice(3))); doc.moveDown(0.2); continue; }
    if (/^[-*] /m.test(b)) { for (const li of b.split("\n")) doc.font("Helvetica").fontSize(10.5).fillColor("#333").text(T("•  " + li.replace(/^[-*] /, "")), { indent: 8, lineGap: 2 }); doc.moveDown(0.5); continue; }
    doc.font("Helvetica").fontSize(10.5).fillColor("#333").text(T(b.replace(/\[\[[^\]]*\]\]/g, "")), { lineGap: 2 }); doc.moveDown(0.6);
  }
  doc.fontSize(8).fillColor("#888").text(T(`${appName(s.profile)} · published ${(r.publishedAt ?? r.updatedAt).toISOString().slice(0, 10)}`), 56, doc.page.height - 60, { lineBreak: false });
  doc.end();
  return { body: await done, filename };
}
