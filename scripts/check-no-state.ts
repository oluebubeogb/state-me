/**
 * Fails when a Nigerian state name (or a country/currency literal) is hard-coded anywhere in the
 * deployable source. Runs as part of `npm test` and `npm run check:no-state`.
 * Terms live in scripts/no-state/terms.json, which is excluded, along with the state config and seed content
 * files listed under "allow" there (paths relative to the repo; a trailing "/" allows a whole folder).
 */
import { readFileSync, readdirSync, statSync, existsSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

export interface Hit { file: string; line: number; term: string; text: string }
export interface Terms { everywhere: string[]; sourceOnly: string[]; allow?: string[] }

/** True when a repo-relative path is a state config or seed content file allowed to name real places. */
export function isAllowed(rel: string, allow: string[] = []) {
  const p = rel.split(path.sep).join("/");
  return allow.some((a) => (a.endsWith("/") ? p.startsWith(a) : p === a));
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const TERMS_FILE = path.join(ROOT, "scripts/no-state/terms.json");
export const loadTerms = (): Terms => JSON.parse(readFileSync(TERMS_FILE, "utf8"));

const SCAN = ["src", "public", "config", "scripts", "drizzle", "tests", "docker", "README.md", "Dockerfile", "docker-compose.yml", ".env.example", "package.json", "next.config.ts"];
const SKIP_DIRS = new Set(["node_modules", ".next", "vendor", ".git"]);
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|css|md|sql|csv|svg|html|txt|yml|yaml|sh|example)$|Dockerfile$/;

function walk(p: string, out: string[]) {
  if (!existsSync(p)) return;
  const st = statSync(p);
  if (st.isDirectory()) { for (const n of readdirSync(p)) if (!SKIP_DIRS.has(n)) walk(path.join(p, n), out); }
  else if (TEXT.test(p) || path.basename(p).startsWith(".env")) out.push(p);
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Case-sensitive, whole-word match, so a longer word that merely starts with a listed term does not count. */
export function termRegex(terms: string[]) {
  return new RegExp(`(?<![\\p{L}\\p{N}_])(${terms.map(esc).join("|")})(?![\\p{L}\\p{N}_])`, "gu");
}

export function scanFiles(files: string[], terms: Terms, root = ROOT): Hit[] {
  const all = termRegex(terms.everywhere), src = termRegex(terms.sourceOnly);
  const hits: Hit[] = [];
  for (const f of files) {
    if (path.resolve(f) === TERMS_FILE) continue;
    const rel = path.relative(root, f);
    if (isAllowed(rel, terms.allow)) continue;
    const lines = readFileSync(f, "utf8").split(/\r?\n/);
    const isSrc = rel.startsWith("src" + path.sep) || rel.startsWith("public" + path.sep);
    lines.forEach((text, i) => {
      for (const re of isSrc ? [all, src] : [all]) {
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(text))) hits.push({ file: rel, line: i + 1, term: m[1], text: text.trim().slice(0, 160) });
      }
    });
  }
  return hits;
}

export function scanRepo(root = ROOT, terms = loadTerms()) {
  const files: string[] = [];
  for (const p of SCAN) walk(path.join(root, p), files);
  return { files: files.length, hits: scanFiles(files, terms, root) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { files, hits } = scanRepo();
  if (hits.length) {
    console.error(`✗ Hard-coded state/country terms found (${hits.length}). Move them into config or the database:`);
    for (const h of hits) console.error(`  ${h.file}:${h.line}  "${h.term}"  ${h.text}`);
    process.exit(1);
  }
  console.log(`✓ No hard-coded state names (${files} files scanned)`);
}
