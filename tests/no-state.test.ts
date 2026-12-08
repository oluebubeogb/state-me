import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync, mkdirSync } from "fs";
import path from "path";
import os from "os";
import { scanRepo, scanFiles, loadTerms, isAllowed } from "../scripts/check-no-state";

describe("no hard-coded state", () => {
  it("the repository contains no state names, country or currency literals", () => {
    const { files, hits } = scanRepo();
    expect(files).toBeGreaterThan(50);
    expect(hits, hits.map((h) => `${h.file}:${h.line} ${h.term}`).join("\n")).toEqual([]);
  });

  it("detects a hard-coded state name (built from the term list, so this file stays clean)", () => {
    const terms = loadTerms();
    const dir = mkdtempSync(path.join(os.tmpdir(), "nostate-"));
    mkdirSync(path.join(dir, "src"));
    const f = path.join(dir, "src", "bad.ts");
    writeFileSync(f, `export const title = "${terms.everywhere[0]} State Government";\nexport const cur = "${terms.sourceOnly[0]}";\n`);
    const hits = scanFiles([f], terms, dir);
    expect(hits.map((h) => h.term)).toEqual([terms.everywhere[0], terms.sourceOnly[0]]);
  });

  it("matches whole words only", () => {
    const terms = { everywhere: ["Abc"], sourceOnly: [] };
    const dir = mkdtempSync(path.join(os.tmpdir(), "nostate-"));
    const f = path.join(dir, "x.ts");
    writeFileSync(f, "const a = 'Abcdef'; const b = 'xAbc';\nconst c = 'Abc';\n");
    expect(scanFiles([f], terms, dir).map((h) => h.line)).toEqual([2]);
  });

  it("allows named places only in state config and seed content files", () => {
    const terms = loadTerms();
    for (const a of terms.allow ?? []) expect(a.startsWith("config/"), a).toBe(true);
    expect(isAllowed("config/x/seed.json", ["config/x/"])).toBe(true);
    expect(isAllowed("config/x.json", ["config/x.json"])).toBe(true);
    expect(isAllowed("src/lib/x.ts", ["config/x/"])).toBe(false);
    expect(isAllowed("config/xy.json", ["config/x.json"])).toBe(false);
    const dir = mkdtempSync(path.join(os.tmpdir(), "nostate-"));
    mkdirSync(path.join(dir, "config", "s"), { recursive: true });
    const f = path.join(dir, "config", "s", "seed.json");
    writeFileSync(f, `{"name": "${terms.everywhere[0]}"}`);
    expect(scanFiles([f], { ...terms, allow: ["config/s/"] }, dir)).toEqual([]);
    expect(scanFiles([f], { ...terms, allow: [] }, dir).length).toBe(1);
  });
});
