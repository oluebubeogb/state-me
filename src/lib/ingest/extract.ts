/** Local parsers first: CSV (own parser), XLSX/XLS (SheetJS), PDF (poppler pdftotext), DOCX (mammoth). */
import { execFile } from "child_process";
import { promisify } from "util";
import { mkdtemp, writeFile, rm } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import * as XLSX from "xlsx";
import mammoth from "mammoth";
import { parseCsv } from "../csv";

const run = promisify(execFile);
export type FileType = "csv" | "xlsx" | "xls" | "pdf" | "docx";
export interface Sheet { name: string; headers: string[]; rows: string[][] }
export type Extracted = { kind: "table"; sheets: Sheet[] } | { kind: "text"; pages: string[] };

export const ACCEPT: Record<FileType, string[]> = {
  csv: ["text/csv", "application/vnd.ms-excel", "text/plain", "application/octet-stream"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream", "application/zip"],
  xls: ["application/vnd.ms-excel", "application/octet-stream"],
  pdf: ["application/pdf", "application/octet-stream"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/octet-stream", "application/zip"],
};

/** Type from extension, confirmed by magic bytes. Returns null for anything else. */
export function detectType(filename: string, buf: Buffer): FileType | null {
  const ext = path.extname(filename).toLowerCase().slice(1) as FileType;
  if (!(ext in ACCEPT)) return null;
  const head = buf.subarray(0, 8);
  const zip = head[0] === 0x50 && head[1] === 0x4b;
  const ole = head.toString("hex").startsWith("d0cf11e0a1b11ae1");
  if (ext === "pdf") return head.toString("latin1").startsWith("%PDF") ? "pdf" : null;
  if (ext === "xlsx" || ext === "docx") return zip ? ext : null;
  if (ext === "xls") return ole ? "xls" : null;
  // CSV: must be text (no NUL bytes in the first 4 KB).
  if (ext === "csv") return buf.subarray(0, 4096).includes(0) ? null : "csv";
  return null;
}

const clean = (rows: unknown[][]) => rows.map((r) => r.map((c) => (c == null ? "" : c instanceof Date ? c.toISOString().slice(0, 10) : String(c).trim()))).filter((r) => r.some((c) => c !== ""));

function toSheet(name: string, rows: string[][]): Sheet {
  // Header row = first row with at least two non-empty cells.
  const hi = Math.max(0, rows.findIndex((r) => r.filter(Boolean).length >= 2));
  const headers = (rows[hi] ?? []).map((h, i) => h || `Column ${i + 1}`);
  return { name, headers, rows: rows.slice(hi + 1).map((r) => headers.map((_, i) => r[i] ?? "")) };
}

export async function extract(buf: Buffer, type: FileType): Promise<Extracted> {
  if (type === "csv") return { kind: "table", sheets: [toSheet("CSV", clean(parseCsv(buf.toString("utf8"))))] };
  if (type === "xlsx" || type === "xls") {
    const wb = XLSX.read(buf, { type: "buffer", cellDates: true });
    const sheets = wb.SheetNames.map((n) => toSheet(n, clean(XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, raw: false, defval: "" })))).filter((s) => s.rows.length);
    return { kind: "table", sheets };
  }
  if (type === "docx") {
    const r = await mammoth.extractRawText({ buffer: buf });
    const text = r.value.replace(/\n{3,}/g, "\n\n").trim();
    // DOCX has no pages; split into ~3000-character chunks on paragraph boundaries so references stay useful.
    const pages: string[] = [];
    let cur = "";
    for (const para of text.split(/\n\n/)) { if ((cur + para).length > 3000 && cur) { pages.push(cur.trim()); cur = ""; } cur += para + "\n\n"; }
    if (cur.trim()) pages.push(cur.trim());
    return { kind: "text", pages };
  }
  const dir = await mkdtemp(path.join(tmpdir(), "sme-pdf-"));
  try {
    const f = path.join(dir, "in.pdf");
    await writeFile(f, buf);
    const { stdout } = await run("pdftotext", ["-layout", "-enc", "UTF-8", f, "-"], { maxBuffer: 50 * 1024 * 1024, timeout: 60_000 });
    return { kind: "text", pages: stdout.split("\f").map((p) => p.trim()).filter((p, i, a) => p || i < a.length - 1).map((p) => p.trim()) };
  } finally { await rm(dir, { recursive: true, force: true }); }
}
