// Dev only: capture screenshots at desktop and phone width. Usage: node scripts/dev/shots.mjs <token-file> <outdir>
import { chromium } from "playwright";
import { readFileSync } from "fs";
const [tokFile, out] = process.argv.slice(2);
const token = readFileSync(tokFile, "utf8").trim();
const BASE = process.env.BASE ?? "http://localhost:3300";
const P = JSON.parse(process.env.SHOT_IDS);
const browser = await chromium.launch();
async function run(name, vp) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, permissions: ["geolocation"], geolocation: { latitude: 9.5, longitude: 8.0 } });
  const anon = await browser.newContext({ viewport: vp });
  await ctx.addCookies([{ name: "sme_session", value: token, url: BASE }]);
  const pg = await ctx.newPage(), pub = await anon.newPage();
  const shot = async (p, path, file, wait = 600) => { await p.goto(BASE + path, { waitUntil: "networkidle" }); await p.waitForTimeout(wait); await p.screenshot({ path: `${out}/${name}-${file}.png`, fullPage: true }); console.log(name, file, p.url()); };
  await shot(pg, "/setup", "01a-setup-wizard-start");
  await shot(pg, "/setup?step=1", "01b-setup-wizard-profile-branding");
  await shot(pg, "/setup?step=2", "01c-setup-wizard-geography");
  await shot(pg, "/dashboard", "02-executive-dashboard", 1200);
  await shot(pg, "/budget", "03-budget-performance", 1000);
  await shot(pg, "/projects/map", "04-project-map", 2500);
  await shot(pg, `/projects/${P.project}`, "05-project-detail-site-visit", 2500);
  await shot(pg, `/results/indicators/${P.indicator}`, "06a-indicator", 1000);
  await shot(pg, "/results/scorecard", "06b-scorecard", 1000);
  await shot(pub, "/report", "07-citizen-report-form");
  await shot(pub, "/open-data", "08-public-open-data", 1200);
  // drill-down paths. Budget: total spent -> by MDA -> one MDA's budget lines.
  const fy = P.fy;
  await shot(pg, `/explore/budget.spent?fy=${fy}&by=mda`, "09a-drill-budget-spent-by-mda");
  await shot(pg, `/explore/budget.spent?fy=${fy}&mda=${P.mda}&by=record`, "09b-drill-one-mda-budget-lines");
  // Projects: contract value by area -> one area by next level -> that sub-area's projects.
  await shot(pg, `/explore/projects.contract?by=area`, "09c-drill-projects-by-area");
  const firstArea = async (prefix) => pg.$$eval("a[href*='area=']", (as, pre) => as.map((a) => a.getAttribute("href")).find((h) => h.startsWith(pre) && !h.includes("__none") && !h.includes("by=")), prefix);
  const lga = await firstArea("/explore/projects.contract?area=");
  if (lga) {
    await shot(pg, `${lga}&by=area`, "09d-drill-one-area-by-subarea");
    const sub = await pg.$$eval("a[href*='area=']", (as, cur) => as.map((a) => a.getAttribute("href")).find((h) => h.startsWith("/explore/projects.contract?area=") && !h.includes(cur) && !h.includes("by=") && !h.includes("__none")), lga.split("area=")[1]);
    if (sub) await shot(pg, `${sub}&by=record`, "09e-drill-subarea-projects");
  }
  await shot(pub, `/open-data/explore/budget.spent?fy=${fy}&by=mda`, "09f-public-drill-by-mda");
  await ctx.close(); await anon.close();
}
await run("desktop", { width: 1440, height: 900 });
await run("phone", { width: 390, height: 844 });
await browser.close();
