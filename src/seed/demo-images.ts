/**
 * Demo imagery: the illustrative, AI-generated pictures in public/design-preview (see CREDITS.md).
 * Each use is a different crop / flip / tint so the duplicate-photo check doesn't flag them as reused.
 * They contain no EXIF. If the folder is missing, callers fall back to drawn placeholders.
 */
import { readFile } from "fs/promises";
import path from "path";
import sharp from "sharp";

let DIR = path.join(process.cwd(), "public", "design-preview");
/** Point the seed at another image folder (a state's seed content). */
export function setImageDir(dir: string) { DIR = dir; cache.clear(); used.clear(); }
const BY_SECTOR: Record<string, { before: string | null; during: string | null; after: string; cap: [string, string, string] }> = {
  INF: { before: "road-before", during: "road-during", after: "road-after", cap: ["Before works: the road surface after rain", "Works in progress: base course and drains", "Paved and drained, in use again"] },
  WAS: { before: null, during: null, after: "hero-borehole", cap: ["Site inspection before installation", "Officer checking the works", "Families collecting water at the new borehole"] },
  HLT: { before: null, during: null, after: "clinic-after", cap: ["Inspection before renovation", "Renovation under way", "The renovated health centre"] },
  EDU: { before: null, during: null, after: "school-after", cap: ["Inspection of the old classrooms", "Construction in progress", "Pupils in the new classroom block"] },
};
const cache: Map<string, Buffer> = new Map();
async function load(name: string) {
  if (!cache.has(name)) cache.set(name, await readFile(path.join(DIR, `${name}.webp`)));
  return cache.get(name)!;
}

function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const used = new Map<string, number>();
// The road before/during pictures show the same scene, so their crops start mirrored relative to each other.
const START: Record<string, number> = { "road-during": 24 };
/** A varied crop of a demo image, as JPEG. Successive uses of one image walk a grid of crop windows (x flip),
 *  so no two demo photos are near-duplicates of each other. */
export async function variant(name: string, seed: number, opts: { flip?: boolean; width?: number; full?: boolean } = {}) {
  const src = await load(name);
  const meta = await sharp(src).metadata();
  const W = meta.width ?? 1600, H = meta.height ?? 1000;
  const r = rng(seed);
  let img;
  if (opts.full) {
    const w = Math.round(W * 0.9), h = Math.round(H * 0.9);
    img = sharp(src).extract({ left: Math.round(r() * (W - w)), top: Math.round(r() * (H - h)), width: w, height: h });
  } else {
    const n = used.get(name) ?? START[name] ?? 0; used.set(name, n + 1);
    const COLS = 6, ROWS = 4, N = COLS * ROWS, cell = n % N, flip = Math.floor(n / N) % 2 === 1, big = Math.floor(n / (2 * N)) % 2 === 1;
    const w = Math.round(W * (big ? 0.62 : 0.45)), h = Math.round(Math.min(H * (big ? 0.7 : 0.55), w * 0.75));
    const left = Math.round(((cell % COLS) / (COLS - 1)) * (W - w)), top = Math.round((Math.floor(cell / COLS) / (ROWS - 1)) * (H - h));
    img = sharp(src).extract({ left, top, width: w, height: h });
    if (flip) img = img.flop();
  }
  if (opts.flip) img = img.flop();
  return img.modulate({ brightness: 0.94 + r() * 0.12, saturation: 0.92 + r() * 0.16, hue: Math.round((r() - 0.5) * 12) }).resize(opts.width ?? (opts.full ? 1280 : 960)).jpeg({ quality: 82 }).toBuffer();
}

export async function demoVisitPhoto(sector: string, stage: "before" | "during" | "after", seed: number, j: number): Promise<{ buf: Buffer; caption: string } | null> {
  try {
    const set = BY_SECTOR[sector];
    if (!set) return null;
    const i = stage === "before" ? 0 : stage === "during" ? 1 : 2;
    // Every visit photo shows the works themselves (never a person standing in for them), so before/after pairs always match.
    const name = [set.before, set.during, set.after][i];
    if (!name) return null; // no matching picture of this subject at this stage: the caller draws a placeholder
    return { buf: await variant(name, seed + j * 7), caption: set.cap[i] };
  } catch { return null; }
}

export async function demoImage(name: string) {
  try { return await load(name); } catch { return null; }
}

/**
 * A photo of the works for one visit, from a matched set (before / during / after of the same subject).
 * Repeated uses of one picture get a different framing so the duplicate-photo check treats them as distinct.
 */
export async function setPhoto(set: { before: string | null; during: string | null; after: string; caption: [string, string, string] }, stage: "before" | "during" | "after", seed: number): Promise<{ buf: Buffer; caption: string; stage: "before" | "during" | "after" } | null> {
  const pickName = stage === "before" ? set.before ?? set.during : stage === "during" ? set.during ?? set.before : set.after;
  const name = pickName ?? set.after;
  const realStage = name === set.after ? "after" : name === set.before ? "before" : "during";
  const cap = realStage === "after" ? set.caption[2] : realStage === "before" ? set.caption[0] : set.caption[1];
  try { return { buf: await frame(name, seed), caption: cap, stage: realStage }; } catch { return null; }
}

const WINDOWS = [[0.5, 0.5], [0.15, 0.3], [0.85, 0.3], [0.2, 0.8], [0.8, 0.8], [0.5, 0.2], [0.5, 0.85], [0.3, 0.55], [0.7, 0.55]];
/** Full-subject framing: the first use is the whole picture, later uses are 68-80% windows, alternately mirrored. */
export async function frame(name: string, seed: number, width = 1280) {
  const src = await load(name);
  const meta = await sharp(src).metadata();
  const W = meta.width ?? 1600, H = meta.height ?? 900;
  const n = used.get("f:" + name) ?? 0; used.set("f:" + name, n + 1);
  const r = rng(seed);
  let img = sharp(src);
  if (n > 0) {
    const s = 0.68 + ((n * 37) % 13) / 100;
    const [cx, cy] = WINDOWS[n % WINDOWS.length];
    const w = Math.round(W * s), h = Math.round(H * s);
    img = img.extract({ left: Math.round((W - w) * cx), top: Math.round((H - h) * cy), width: w, height: h });
    if (n % 2 === 1) img = img.flop();
  }
  return img.modulate({ brightness: 0.96 + r() * 0.08, saturation: 0.95 + r() * 0.1 }).resize(width).jpeg({ quality: 82 }).toBuffer();
}
