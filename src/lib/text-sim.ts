/** Cheap text similarity (word-trigram Jaccard) for duplicate detection without AI. */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2);
function shingles(s: string) {
  const w = norm(s);
  const out = new Set<string>();
  if (w.length < 3) w.forEach((x) => out.add(x));
  for (let i = 0; i + 2 < w.length; i++) out.add(w.slice(i, i + 3).join(" "));
  w.forEach((x) => out.add(x));
  return out;
}
export function similarity(a: string, b: string) {
  const A = shingles(a), B = shingles(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}
export function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000, t = (d: number) => (d * Math.PI) / 180;
  const dLat = t(b.lat - a.lat), dLng = t(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Heuristic spam score 0..1 (links, repeated characters, shouting, very short). */
export function spamScore(text: string) {
  let s = 0;
  const links = (text.match(/https?:\/\//g) ?? []).length;
  if (links >= 2) s += 0.5; else if (links === 1) s += 0.2;
  if (/(.)\1{7,}/.test(text)) s += 0.3;
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (letters.length > 20 && letters === letters.toUpperCase()) s += 0.2;
  if (text.trim().length < 12) s += 0.3;
  if (/\b(viagra|casino|crypto giveaway|loan offer|click here|bet now)\b/i.test(text)) s += 0.6;
  return Math.min(1, s);
}
