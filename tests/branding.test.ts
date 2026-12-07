import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { themeCss, buildManifest, appName, pageTitle, BLANK_PROFILE, safeColor } from "@/lib/profile";
import { mergeSettings, loadSettings } from "@/lib/settings";
import { money } from "@/lib/format";
import { parseStateConfig } from "@/lib/state-config";

const cfg = parseStateConfig(JSON.parse(readFileSync("config/state.example.json", "utf8")));

describe("branding comes from configuration", () => {
  it("theme CSS uses the configured colours and rejects unsafe values", () => {
    const css = themeCss({ primaryColor: "#123456", accentColor: "#abcdef" });
    expect(css).toContain("#123456");
    expect(css).toContain("#abcdef");
    const bad = themeCss({ primaryColor: "red;}</style><script>", accentColor: "#abcdef" });
    expect(bad).not.toContain("<script>");
    expect(safeColor("javascript:1", "#000000")).toBe("#000000");
  });

  it("manifest, titles and app name follow the profile", () => {
    const p = { ...BLANK_PROFILE, ...cfg.profile, currency: { ...BLANK_PROFILE.currency, ...cfg.profile.currency } };
    const m = buildManifest(p as typeof BLANK_PROFILE);
    expect(m.name).toContain(cfg.profile.name);
    expect(m.theme_color).toBe(cfg.profile.primaryColor);
    expect(JSON.stringify(m.icons)).toContain("/brand/icon/");
    expect(appName(p as typeof BLANK_PROFILE)).toContain(cfg.profile.name);
    expect(pageTitle(p as typeof BLANK_PROFILE, "Budget")).toMatch(/^Budget \| /);
  });

  it("a blank install is neutral", () => {
    const s = mergeSettings([]);
    expect(s.profile.name).toBe("");
    expect(appName(s.profile)).toBe("Monitoring & Evaluation");
    expect(s.setupComplete).toBe(false);
  });

  it("money uses the configured currency symbol", async () => {
    const s = await loadSettings();
    expect(s.profile.currency.symbol).toBe(cfg.profile.currency.symbol);
    expect(money(1500000, s.profile.currency)).toContain(cfg.profile.currency.symbol);
    const other = money(1500000, { code: "XYZ", symbol: "¤", locale: "en" });
    expect(other).toContain("¤");
  });

  it("the loaded profile is the demo profile from config", async () => {
    const s = await loadSettings();
    expect(s.profile.name).toBe(cfg.profile.name);
    expect(s.profile.primaryColor).toBe(cfg.profile.primaryColor);
    expect(s.areaLevels.map((l) => l.label)).toEqual(cfg.areaLevels.map((l) => l.label));
    expect(s.ai.models.text).toBe(cfg.ai?.models?.text);
  });
});
