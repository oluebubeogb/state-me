import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { parseStateConfig, importCsv } from "@/lib/state-config";
import { parseCsv } from "@/lib/csv";

describe("state configuration", () => {
  it("the example config is valid and fictional", () => {
    const cfg = parseStateConfig(JSON.parse(readFileSync("config/state.example.json", "utf8")));
    expect(cfg.profile.name).toBe("Demo State");
    expect(cfg.areas.length).toBeGreaterThan(0);
    expect(cfg.mdas.length).toBeGreaterThan(0);
  });
  it("rejects invalid configs", () => {
    expect(() => parseStateConfig({ profile: { name: "" } })).toThrow();
    expect(() => parseStateConfig({ profile: { name: "X", currency: { code: "X", symbol: "x" }, primaryColor: "red" }, areaLevels: [{ key: "a", label: "A", plural: "As" }] })).toThrow();
  });
  it("CSV parser handles quotes, commas and newlines", () => {
    expect(parseCsv('a,b\n"x, y","say ""hi"""\n"multi\nline",2\n')).toEqual([["a", "b"], ["x, y", 'say "hi"'], ["multi\nline", "2"]]);
  });
  it("imports areas (with parents), sectors and MDAs from CSV, updating by code", async () => {
    const top = await importCsv("areas", "code,name,parent_code,lat,lng\nTST-1,Test Area,,1.5,2.5\n", { level: 0 });
    expect(top.inserted).toBe(1);
    const child = await importCsv("areas", "code,name,parent_code\nTST-1-A,Test Ward,TST-1\nTST-X,Orphan,NOPE\n", { level: 1 });
    expect(child.inserted).toBe(1);
    expect(child.errors.join(" ")).toMatch(/NOPE/);
    const [p] = await db.select().from(schema.areas).where(eq(schema.areas.code, "TST-1"));
    const [c] = await db.select().from(schema.areas).where(eq(schema.areas.code, "TST-1-A"));
    expect(c.parentId).toBe(p.id);
    expect(c.path.startsWith(p.path)).toBe(true);
    await importCsv("areas", "code,name,parent_code\nTST-1,Renamed Area,\n", { level: 0 });
    const [r] = await db.select().from(schema.areas).where(eq(schema.areas.code, "TST-1"));
    expect(r.name).toBe("Renamed Area");
    expect(r.id).toBe(p.id);
    expect((await importCsv("sectors", "code,name\nTSX,Test Sector\n")).inserted).toBe(1);
    expect((await importCsv("mdas", "code,name,short_name,kind,sector_code\nTMDA,Test Agency,TA,agency,TSX\n")).inserted).toBe(1);
    const [m] = await db.select().from(schema.mdas).where(eq(schema.mdas.code, "TMDA"));
    const [s] = await db.select().from(schema.sectors).where(eq(schema.sectors.code, "TSX"));
    expect(m.sectorId).toBe(s.id);
  });
});
