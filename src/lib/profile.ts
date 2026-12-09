/**
 * State profile types and pure helpers. There are deliberately no state names, colours of a real
 * government, currency symbols or fiscal years here: they all arrive from the setup wizard / config file.
 */
export interface Currency { code: string; symbol: string; locale: string; name?: string }
export interface AreaLevel { key: string; label: string; plural: string }

export interface StateProfile {
  name: string;
  shortName: string;
  officialName: string;
  country: string;
  tagline: string;
  executiveTitle: string;
  meUnitName: string;
  /** Short office label for the header brand block, e.g. "SA, Monitoring & Evaluation". Empty = derived. */
  meUnitShort?: string;
  /** Extra-short office label for tight spaces, e.g. "SA, M&E". Empty = derived. */
  meUnitCompact?: string;
  contactEmail: string;
  contactPhone: string;
  primaryColor: string;
  accentColor: string;
  /** Storage key of the uploaded logo, or "" for none. */
  logoKey: string;
  currency: Currency;
  timezone: string;
  mapCenter: { lat: number; lng: number; zoom: number };
  fiscalYearStartMonth: number;
  planTitle: string;
}

export interface Rules {
  ragGreenGap: number;
  ragAmberGap: number;
  stalledDays: number;
  citizenRateLimitPerHour: number;
  uploadMaxMb: number;
  /** Spend % minus physical % above this raises an anomaly. */
  spendProgressGap: number;
}

export interface AiSettings {
  enabled: boolean;
  monthlyBudgetUsd: number;
  costPerSecondUsd: number;
  /** Replicate model refs. Empty = that AI feature is off. Set in Admin -> AI. */
  models: { text: string; fast: string; vision: string; embed: string };
}

/** Neutral placeholders until setup runs. Generic by design. */
export const BLANK_PROFILE: StateProfile = {
  name: "", shortName: "", officialName: "", country: "", tagline: "",
  executiveTitle: "Executive", meUnitName: "Monitoring and Evaluation",
  contactEmail: "", contactPhone: "",
  primaryColor: "#334155", accentColor: "#0EA5E9", logoKey: "",
  currency: { code: "", symbol: "", locale: "en" },
  timezone: "UTC", mapCenter: { lat: 0, lng: 0, zoom: 2 }, fiscalYearStartMonth: 1, planTitle: "Development Plan",
};
export const DEFAULT_RULES: Rules = { ragGreenGap: 10, ragAmberGap: 25, stalledDays: 90, citizenRateLimitPerHour: 5, uploadMaxMb: 15, spendProgressGap: 30 };
export const DEFAULT_AI: AiSettings = { enabled: true, monthlyBudgetUsd: 20, costPerSecondUsd: 0.0014, models: { text: "", fast: "", vision: "", embed: "" } };
export const DEFAULT_LEVELS: AreaLevel[] = [{ key: "area", label: "Area", plural: "Areas" }];

const HEX = /^#[0-9a-fA-F]{6}$/;
export const safeColor = (c: string | undefined, fallback: string) => (c && HEX.test(c) ? c : fallback);

/** Mix a hex colour with white (amount 0..1) for tints. */
export function tint(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const m = (v: number) => Math.round(v + (255 - v) * amount);
  return `#${[m(r), m(g), m(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
export function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const m = (v: number) => Math.round(v * (1 - amount));
  return `#${[m(r), m(g), m(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** CSS variables injected in <head> at runtime: the theme is data, not code. */
export function themeCss(p: Pick<StateProfile, "primaryColor" | "accentColor">) {
  const primary = safeColor(p.primaryColor, BLANK_PROFILE.primaryColor);
  const accent = safeColor(p.accentColor, BLANK_PROFILE.accentColor);
  return `:root{--brand:${primary};--brand-dark:${shade(primary, 0.25)};--brand-soft:${tint(primary, 0.88)};--brand-mist:${tint(primary, 0.95)};--accent:${accent};--accent-soft:${tint(accent, 0.8)};}`;
}

export const appName = (p: StateProfile) => (p.name ? `${p.name} M&E` : "Monitoring & Evaluation");
export const pageTitle = (p: StateProfile, page?: string) => (page ? `${page} | ${appName(p)}` : `${appName(p)} | ${p.officialName || p.name || "Portal"}`);

export function buildManifest(p: StateProfile) {
  const name = appName(p);
  const icon = (size: number) => ({ src: `/brand/icon/${size}`, sizes: `${size}x${size}`, type: "image/png" });
  return {
    name: p.officialName ? `${p.officialName}: Monitoring & Evaluation` : name,
    short_name: p.shortName ? `${p.shortName} M&E` : "M&E",
    description: p.tagline || "Budgets, projects, results and citizen feedback.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone" as const,
    background_color: "#ffffff",
    theme_color: safeColor(p.primaryColor, BLANK_PROFILE.primaryColor),
    icons: [icon(192), icon(512), { ...icon(512), purpose: "maskable" as const }],
    shortcuts: [
      { name: "Site visit", url: "/field", icons: [icon(192)] },
      { name: "Report an issue", url: "/report", icons: [icon(192)] },
    ],
  };
}

export const levelLabel = (levels: AreaLevel[], level: number, plural = false) => {
  const l = levels[level] ?? levels[levels.length - 1] ?? DEFAULT_LEVELS[0];
  return plural ? l.plural : l.label;
};

const ABIA_OFFICE = /special adviser to the governor on monitoring and evaluation/i;

/** Header brand-block labels: configured short/extra-short labels, with a code-level fallback so existing deployments need no reseed. */
export function brandUnitLabels(p: Pick<StateProfile, "meUnitName" | "meUnitShort" | "meUnitCompact">) {
  const full = (p.meUnitName || "").trim();
  const abia = ABIA_OFFICE.test(full);
  const short = (p.meUnitShort || "").trim() || (abia ? "SA, Monitoring & Evaluation" : full);
  const compact = (p.meUnitCompact || "").trim() || (abia ? "SA, M&E" : short);
  return { short, compact };
}
