import { describe, it, expect, afterEach } from "vitest";
import { eq } from "drizzle-orm";
import * as XLSX from "xlsx";
import PDFDocument from "pdfkit";
import JSZip from "jszip";
import { db, schema } from "@/db";
import { detectType, extract } from "@/lib/ingest/extract";
import { uploadSource, confirmMapping, approveItem, rejectItem } from "@/lib/ingest/pipeline";
import { suggestMappingRules, guessTarget, parseNumber, parseDate } from "@/lib/ingest/targets";
import { loadLookups } from "@/lib/lookups";
import { actorOf, mockAi, unmockAi } from "./helpers";

/* ---------- small sample files, generated so the repo holds no binaries ---------- */
async function samples() {
  const lk = await loadLookups();
  const mda = lk.mdas[0];
  const rows = [["Line code", "Description", "MDA", "Approved budget", "Released", "Expenditure"], ["T-001", "Test line one", mda.code, "1,000,000", "400000", "250000"], ["T-002", "Test line two", mda.code, "500000", "", "unknown"]];
  const csv = Buffer.from(rows.map((r) => r.map((c) => (c.includes(",") ? `"${c}"` : c)).join(",")).join("\n"));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Budget");
  const xlsx = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  const xls = XLSX.write(wb, { type: "buffer", bookType: "biff8" }) as Buffer;
  const pdf = await new Promise<Buffer>((res) => {
    const d = new PDFDocument(); const chunks: Buffer[] = [];
    d.on("data", (c) => chunks.push(c)); d.on("end", () => res(Buffer.concat(chunks)));
    d.text("Quarterly report of the works ministry."); d.text("Road rehabilitation progressed well this quarter."); d.addPage(); d.text("Recommendation: speed up payment certificates."); d.end();
  });
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>About the ministry</w:t></w:r></w:p><w:p><w:r><w:t>The ministry builds and maintains public roads and bridges.</w:t></w:r></w:p><w:p><w:r><w:t>Finding: maintenance budgets were released late.</w:t></w:r></w:p></w:body></w:document>`);
  const docx = await zip.generateAsync({ type: "nodebuffer" });
  return { csv, xlsx, xls, pdf, docx, mda };
}

describe("document ingestion", () => {
  afterEach(() => unmockAi());

  it("detects types by extension AND content", async () => {
    const s = await samples();
    expect(detectType("a.csv", s.csv)).toBe("csv");
    expect(detectType("a.xlsx", s.xlsx)).toBe("xlsx");
    expect(detectType("a.xls", s.xls)).toBe("xls");
    expect(detectType("a.pdf", s.pdf)).toBe("pdf");
    expect(detectType("a.docx", s.docx)).toBe("docx");
    expect(detectType("a.pdf", s.csv)).toBeNull(); // wrong content
    expect(detectType("a.exe", s.pdf)).toBeNull();
  });

  it("extracts tables and text from every type", async () => {
    const s = await samples();
    for (const [buf, t] of [[s.csv, "csv"], [s.xlsx, "xlsx"], [s.xls, "xls"]] as const) {
      const ex = await extract(buf, t);
      expect(ex.kind, t).toBe("table");
      if (ex.kind === "table") { expect(ex.sheets[0].headers[0]).toBe("Line code"); expect(ex.sheets[0].rows).toHaveLength(2); }
    }
    const pdf = await extract(s.pdf, "pdf");
    expect(pdf.kind === "text" && pdf.pages.length).toBe(2);
    expect(pdf.kind === "text" && pdf.pages[1]).toContain("Recommendation");
    const docx = await extract(s.docx, "docx");
    expect(docx.kind === "text" && docx.pages.join(" ")).toContain("roads and bridges");
  });

  it("rule-based mapping and value parsing", () => {
    const h = ["Line code", "Description", "MDA", "Approved budget", "Released", "Expenditure"];
    expect(guessTarget(h).target).toBe("budget_line");
    expect(suggestMappingRules(h, "budget_line")).toMatchObject({ code: "Line code", description: "Description", mda: "MDA", appropriation: "Approved budget", released: "Released", spent: "Expenditure" });
    expect(parseNumber("1,000,000.50")).toBe(1000000.5);
    expect(parseNumber("(2,500)")).toBe(-2500);
    expect(parseNumber("abc")).toBeNull();
    expect(parseDate("2026-03-05")).toBe("2026-03-05");
  });

  it("CSV, XLSX and XLS: upload -> worker extract -> proposed mapping -> review items with row refs -> approved draft", async () => {
    const s = await samples();
    const me = await actorOf("me.director");
    for (const [name, buf] of [["b.csv", s.csv], ["b.xlsx", s.xlsx], ["b.xls", s.xls]] as const) {
      const ext = name.split(".")[1];
      const f = await uploadSource(me, { filename: name, body: buf, visibility: "private", mdaId: s.mda.id });
      const [row] = await db.select().from(schema.sourceFiles).where(eq(schema.sourceFiles.id, f.id));
      expect(row.status, name).toBe("extracted");
      const [map] = await db.select().from(schema.ingestMappings).where(eq(schema.ingestMappings.sourceFileId, f.id));
      expect(map.targetType).toBe("budget_line");
      expect(map.suggestedBy).toBe("rules");
      const n = await confirmMapping(me, f.id, "budget_line", map.mapping as Record<string, string>);
      expect(n).toBe(2);
      const items = await db.select().from(schema.ingestItems).where(eq(schema.ingestItems.sourceFileId, f.id));
      const good = items.find((i) => i.sourceRef?.endsWith("row:2"))!;
      const bad = items.find((i) => i.sourceRef?.endsWith("row:3"))!;
      expect(good.errors).toEqual([]);
      expect(bad.errors.join(" ")).toMatch(/not a number/);
      // Nothing in the main tables until a human approves.
      expect((await db.select().from(schema.budgetLines).where(eq(schema.budgetLines.sourceFileId, f.id))).length).toBe(0);
      // A duplicate code is refused with a clear message; the reviewer edits it.
      if (ext !== "csv") await expect(approveItem(me, good.id)).rejects.toThrow(/already exists/);
      const rec = await approveItem(me, good.id, { ...(ext !== "csv" ? { code: `T-001-${ext}` } : {}), description: "Test line one (edited)" });
      const [line] = await db.select().from(schema.budgetLines).where(eq(schema.budgetLines.id, rec.id));
      expect(line.lifecycle).toBe("draft");
      expect(line.description).toBe("Test line one (edited)");
      expect(line.appropriation).toBe(1000000);
      expect(line.sourceFileId).toBe(f.id);
      expect(line.sourceRef).toMatch(/row:2$/);
      await rejectItem(me, bad.id);
    }
  });

  it("PDF and DOCX become draft content with page references (plain-text fallback without AI)", async () => {
    const s = await samples();
    const me = await actorOf("me.director");
    const pdf = await uploadSource(me, { filename: "r.pdf", body: s.pdf, visibility: "public" });
    const items = await db.select().from(schema.ingestItems).where(eq(schema.ingestItems.sourceFileId, pdf.id));
    expect(items.map((i) => i.sourceRef).sort()).toEqual(["page:1", "page:2"]);
    const docx = await uploadSource(me, { filename: "p.docx", body: s.docx, visibility: "private" });
    const d = await db.select().from(schema.ingestItems).where(eq(schema.ingestItems.sourceFileId, docx.id));
    expect(d.length).toBeGreaterThan(0);
    const rec = await approveItem(me, d[0].id, { kind: "mda_profile", title: "About the ministry" });
    const [c] = await db.select().from(schema.contentItems).where(eq(schema.contentItems.id, rec.id));
    expect(c.lifecycle).toBe("draft");
    expect(c.kind).toBe("mda_profile");
    expect(c.sourceFileId).toBe(docx.id);
  });

  it("with AI (mocked) narrative documents are structured into typed drafts", async () => {
    const s = await samples();
    const me = await actorOf("me.director");
    mockAi((prompt) => prompt.includes("draft website content") ? JSON.stringify({ overview: "The ministry builds roads.", overviewPage: 1, programmes: [], projectUpdates: [], findings: [{ text: "Budgets were released late.", page: 1 }], recommendations: [], news: [] }) : "{}");
    const f = await uploadSource(me, { filename: "ai.docx", body: Buffer.concat([s.docx]), visibility: "private", intent: "narrative" });
    const items = await db.select().from(schema.ingestItems).where(eq(schema.ingestItems.sourceFileId, f.id));
    expect(items.map((i) => (i.payload as { kind: string }).kind).sort()).toEqual(["evaluation_finding", "mda_profile"]);
  });

  it("with AI (mocked) column mappings are suggested; invalid suggestions are ignored", async () => {
    const me = await actorOf("me.director");
    const lk = await loadLookups();
    mockAi(() => JSON.stringify({ code: "Ref", description: "What", mda: "Org", appropriation: "Money", bogus: "Nope" }));
    const body = Buffer.from(`Ref,What,Org,Money\nZ-1,Thing,${lk.mdas[0].code},100\n`);
    const f = await uploadSource(me, { filename: "odd.csv", body, visibility: "private", intent: "budget_line" });
    const [map] = await db.select().from(schema.ingestMappings).where(eq(schema.ingestMappings.sourceFileId, f.id));
    expect(map.suggestedBy).toBe("ai");
    expect(map.mapping).toEqual({ code: "Ref", description: "What", mda: "Org", appropriation: "Money" });
  });

  it("enforces role, MDA scope, size and type limits, and audits uploads", async () => {
    const s = await samples();
    const field = await actorOf("field.officer"), works = await actorOf("mda.works"), health = await actorOf("mda.health");
    await expect(uploadSource(field, { filename: "a.csv", body: s.csv, visibility: "private" })).rejects.toThrow(/Not allowed/);
    await expect(uploadSource(works, { filename: "a.csv", body: s.csv, visibility: "private", mdaId: health.mdaId })).rejects.toThrow(/own MDA/);
    await expect(uploadSource(works, { filename: "a.pdf", body: s.csv, visibility: "private" })).rejects.toThrow(/accepted/);
    await expect(uploadSource(works, { filename: "big.csv", body: Buffer.alloc(16 * 1024 * 1024, 65), visibility: "private" })).rejects.toThrow(/larger/);
    const ok = await uploadSource(works, { filename: "mine.csv", body: s.csv, visibility: "private" });
    expect(ok.mdaId).toBe(works.mdaId);
    const [it] = await db.select().from(schema.ingestItems).where(eq(schema.ingestItems.sourceFileId, ok.id));
    void it;
    const items = await db.select().from(schema.ingestMappings).where(eq(schema.ingestMappings.sourceFileId, ok.id));
    await expect(confirmMapping(health, ok.id, "budget_line", items[0].mapping as Record<string, string>)).rejects.toThrow();
    const log = await db.select().from(schema.auditLog).where(eq(schema.auditLog.entityId, ok.id));
    expect(log.map((l) => l.action)).toContain("source_file.upload");
  });
});
