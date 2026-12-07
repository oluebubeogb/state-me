/** `npm run import:geo -- <areas|mdas|sectors> <file.csv> [--level N]` */
import { readFile } from "fs/promises";
import { importCsv, type CsvKind } from "@/lib/state-config";
import { pg } from "@/db";

const [kind, file] = process.argv.slice(2);
if (!kind || !file || !["areas", "mdas", "sectors"].includes(kind)) { console.error("usage: import:geo <areas|mdas|sectors> <file.csv> [--level N]"); process.exit(1); }
const li = process.argv.indexOf("--level");
const r = await importCsv(kind as CsvKind, await readFile(file, "utf8"), { level: li > 0 ? Number(process.argv[li + 1]) : 0 });
console.log(`[import] ${r.inserted} rows`);
r.errors.forEach((e) => console.warn(" ", e));
await pg.end();
