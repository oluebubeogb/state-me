/**
 * The built-in PDF fonts (Helvetica) only cover Windows-1252. Characters outside it (for example some
 * currency symbols) would print as junk, so they are swapped for safe text: the configured currency
 * symbol becomes the currency code, and anything else unsupported is dropped.
 */
const WIN1252_EXTRA = new Set([..."€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ"]);
const ok = (ch: string) => { const c = ch.codePointAt(0) ?? 0; return c < 0x100 || WIN1252_EXTRA.has(ch); };

export function pdfSafe(text: string, currency?: { code: string; symbol: string }) {
  let t = text;
  if (currency?.symbol && [...currency.symbol].some((ch) => !ok(ch))) t = t.split(currency.symbol).join(currency.code + " ");
  return [...t].map((ch) => (ok(ch) ? ch : ch === "≥" ? ">=" : ch === "≤" ? "<=" : ch === "→" ? "->" : "")).join("");
}
