import type { Currency } from "./profile";

/** Money in the configured currency. Compact by default (e.g. 1.2bn). */
export function money(n: number | null | undefined, c: Currency, opts: { compact?: boolean } = {}) {
  const v = Number(n ?? 0);
  const compact = opts.compact ?? true;
  const num = compact ? compactNumber(v) : new Intl.NumberFormat(c.locale || "en", { maximumFractionDigits: 2 }).format(v);
  return `${c.symbol || (c.code ? c.code + " " : "")}${num}`;
}
export function compactNumber(v: number) {
  const a = Math.abs(v);
  const f = (x: number, s: string) => `${(v < 0 ? -1 : 1) * Number(x.toFixed(x >= 100 ? 0 : x >= 10 ? 1 : 2))}${s}`;
  if (a >= 1e12) return f(a / 1e12, "tn");
  if (a >= 1e9) return f(a / 1e9, "bn");
  if (a >= 1e6) return f(a / 1e6, "m");
  if (a >= 1e4) return f(a / 1e3, "k");
  return new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(v);
}
export const num = (v: number | null | undefined, d = 0) => new Intl.NumberFormat("en", { maximumFractionDigits: d }).format(Number(v ?? 0));
export const pct = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? "–" : `${Number(v).toFixed(d)}%`);
export function fmtDate(d: string | Date | null | undefined, tz?: string) {
  if (!d) return "–";
  const x = typeof d === "string" ? new Date(d.length === 10 ? d + "T12:00:00Z" : d) : d;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: tz || "UTC" }).format(x);
}
export function fmtDateTime(d: string | Date | null | undefined, tz?: string) {
  if (!d) return "–";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: tz || "UTC" }).format(new Date(d));
}

/** A date `n` days before now (server-side helper; keeps render code free of Date.now()). */
export const daysAgo = (n: number) => new Date(Date.now() - n * 864e5);
