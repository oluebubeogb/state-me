// Dev only: final desktop + phone screenshots. Usage: SHOT_IDS='{"project":..,"story":..}' node scripts/dev/final-shots.mjs <token-file> <outdir>
import { chromium } from "playwright";
import { readFileSync } from "fs";
const [tokFile, out] = process.argv.slice(2);
const token = readFileSync(tokFile, "utf8").trim();
const BASE = process.env.BASE ?? "http://localhost:3300";
const P = JSON.parse(process.env.SHOT_IDS);
const browser = await chromium.launch();
for (const [name, vp, mobile] of [["desktop", { width: 1440, height: 900 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const opts = { viewport: vp, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile };
  const staff = await browser.newContext(opts), anon = await browser.newContext(opts);
  await staff.addCookies([{ name: "sme_session", value: token, url: BASE }]);
  const s = await staff.newPage(), a = await anon.newPage();
  const shot = async (p, path, file, wait = 1500) => { await p.goto(BASE + path, { waitUntil: "networkidle" }); await p.waitForTimeout(wait); await p.screenshot({ path: `${out}/${name}-${file}.png`, fullPage: true }); console.log(`${out}/${name}-${file}.png`); };
  await shot(a, "/", "01-home");
  await shot(s, "/dashboard", "02-dashboard-kpis", 2500);
  await shot(a, `/open-data/projects/${P.project}`, "03-project-public-before-after", 2500);
  await shot(s, `/projects/${P.project}`, "04-project-staff", 2500);
  await shot(a, `/stories/${P.story}`, "05-story");
  await shot(a, "/search?q=road", "06-search-public");
  await shot(s, "/find?q=How%20much%20has%20been%20spent%20on%20health", "07-search-staff-answer");
  await shot(a, "/me-reports", "08-me-reports");
  await shot(a, "/me-reports?type=quarterly&year=2026", "09-me-reports-filtered");
  if (P.report) await shot(a, `/me-reports/${P.report}`, "10-me-report-detail");
  await shot(a, "/about", "11-about-office");
  await shot(s, "/admin/office", "12-admin-office");
  await shot(s, "/publications", "13-publications-staff");
  await shot(a, "/search?q=Q2%202026%20report", "14-search-report");
  await staff.close(); await anon.close();
}
await browser.close();
