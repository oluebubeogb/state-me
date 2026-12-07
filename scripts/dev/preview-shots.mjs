// Dev only: screenshots of the design preview pages. Usage: node scripts/dev/preview-shots.mjs [names...]
import { chromium } from "playwright";
const BASE = process.env.BASE ?? "http://localhost:3301", OUT = process.env.OUT ?? "/workspace/state-me-shots/preview";
const PAGES = { home: "/design-preview/home", dashboard: "/design-preview/dashboard", project: "/design-preview/project", story: "/design-preview/story", search: "/design-preview/search" };
const only = process.argv.slice(2);
const b = await chromium.launch();
for (const [vp, size, dpr] of [["desktop", { width: 1440, height: 900 }, 1], ["phone", { width: 390, height: 844 }, 2]]) {
  const c = await b.newContext({ viewport: size, deviceScaleFactor: dpr, isMobile: vp === "phone", hasTouch: vp === "phone" });
  const p = await c.newPage();
  for (const [name, path] of Object.entries(PAGES)) {
    if (only.length && !only.includes(name)) continue;
    await p.goto(BASE + path, { waitUntil: "networkidle", timeout: 120000 });
    await p.evaluate(() => document.fonts.ready);
    await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await p.waitForTimeout(800);
    const full = name !== "search";
    if (full) await p.screenshot({ path: `${OUT}/${vp}-${name}-fold.png` });
    // In a full-page capture, pin the bottom tab bar to the end of the page instead of mid-page.
    const tag = full ? await p.addStyleTag({ content: ".tabbar{position:static!important}" }) : null;
    await p.screenshot({ path: `${OUT}/${vp}-${name}.png`, fullPage: full });
    if (tag) await tag.evaluate((el) => el.remove());
    if (name === "search") { await p.evaluate(() => document.querySelector("[role=dialog] .overflow-y-auto")?.scrollBy(0, 760)); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/${vp}-search-results.png` }); }
    if (name === "dashboard") { const k = await p.$("#kpis"); if (k) { await k.scrollIntoViewIfNeeded(); await k.screenshot({ path: `${OUT}/${vp}-kpi-cards.png` }); } }
    console.log(vp, name, await p.evaluate(() => document.documentElement.scrollWidth));
  }
  await c.close();
}
await b.close();
