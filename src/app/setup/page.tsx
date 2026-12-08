import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSettings } from "@/lib/settings";
import { getViewer } from "@/lib/auth";
import { setupFinish, setupFiscalYears, setupGeography, setupLoadConfig, setupMdas, setupProfile, setupToken } from "@/app/actions/setup";
import { Notice } from "@/components/ui";

export const metadata = { title: "Setup" };
const STEPS = ["Start", "State profile & branding", "Admin levels & geography", "Sectors, MDAs & classes", "Fiscal years", "Administrator & finish"];

export default async function Setup({ searchParams }: { searchParams: Promise<{ step?: string; msg?: string; loaded?: string }> }) {
  const s = await getSettings();
  const v = await getViewer();
  if (s.setupComplete && v?.actor.role !== "super_admin") redirect("/login");
  const sp = await searchParams;
  const step = Math.max(0, Math.min(5, Number(sp.step ?? 0)));
  const tok = process.env.SETUP_TOKEN;
  const needToken = !s.setupComplete && tok && (await cookies()).get("sme_setup")?.value !== tok;
  const [counts] = await db.select({
    areas: sql<number>`(select count(*)::int from areas)`, mdas: sql<number>`(select count(*)::int from mdas)`, sectors: sql<number>`(select count(*)::int from sectors)`,
    fys: sql<number>`(select count(*)::int from fiscal_years)`, admins: sql<number>`(select count(*)::int from users where role='super_admin')`,
  }).from(sql`(select 1) x`);
  const fys = await db.select().from(schema.fiscalYears);
  const p = s.profile;
  const field = (name: string, label: string, value: string, opts: { type?: string; placeholder?: string; required?: boolean } = {}) => (
    <div><label className="label" htmlFor={name}>{label}</label><input id={name} name={name} defaultValue={value} type={opts.type ?? "text"} placeholder={opts.placeholder} required={opts.required} className={opts.type === "color" ? "h-10 w-20 rounded border border-slate-300" : "input"} /></div>
  );
  return (
    <div className="min-h-screen bg-brand-mist">
      <div className="page-container mx-auto max-w-4xl py-8">
        <div className="mb-6 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo" alt="" className="h-16 w-auto max-w-[96px] object-contain" />
          <div><h1>Set up the M&amp;E platform</h1><p className="text-sm muted">Everything about the state is entered here (or loaded from a config file) and stored in the database. Nothing is built into the code.</p></div>
        </div>
        <ol className="mb-6 flex flex-wrap gap-2 text-sm">
          {STEPS.map((t, i) => <li key={t}><Link href={`/setup?step=${i}`} className={`inline-flex items-center gap-2 rounded-full px-3 py-1 no-underline ${i === step ? "bg-brand text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}><b>{i + 1}</b>{t}</Link></li>)}
        </ol>
        {sp.msg && <div className="mb-4"><Notice tone="ok">{sp.msg}</Notice></div>}
        {sp.loaded && <div className="mb-4"><Notice tone="ok">Config loaded: {counts.areas} areas, {counts.sectors} sectors, {counts.mdas} MDAs, {counts.fys} fiscal years. Review each step, then finish.</Notice></div>}
        <div className="card p-6">
          {needToken ? (
            <form action={setupToken} className="space-y-3"><p>This server needs the setup token (SETUP_TOKEN) before first-run setup.</p><input name="token" className="input" type="password" required /><button className="btn-primary">Continue</button></form>
          ) : step === 0 ? (
            <div className="grid gap-6 md:grid-cols-2">
              <form action={setupLoadConfig} className="space-y-3">
                <h2>Load a state config file</h2>
                <p className="text-sm muted">Upload a JSON file shaped like <code>config/state.example.json</code> (profile, admin levels, areas, sectors, MDAs, economic classes, fiscal years, AI models). Leave empty to load the server&apos;s STATE_CONFIG file.</p>
                <input type="file" name="config" accept="application/json,.json" className="input" />
                <button className="btn-primary">Load config</button>
              </form>
              <div className="space-y-3">
                <h2>Or enter everything by hand</h2>
                <p className="text-sm muted">Go step by step: profile and branding, admin hierarchy with CSV imports, MDAs, fiscal years, then create the first administrator.</p>
                <Link href="/setup?step=1" className="btn-soft">Start manual setup →</Link>
              </div>
            </div>
          ) : step === 1 ? (
            <form action={setupProfile} className="grid gap-4 md:grid-cols-2">
              {field("name", "State name *", p.name, { required: true, placeholder: "e.g. <Name> State" })}
              {field("officialName", "Official name", p.officialName, { placeholder: "e.g. <Name> State Government" })}
              {field("shortName", "Short name", p.shortName)}
              {field("country", "Country", p.country)}
              {field("executiveTitle", "Title of the chief executive", p.executiveTitle, { placeholder: "e.g. Governor" })}
              {field("meUnitName", "M&E office name", p.meUnitName)}
              <div className="md:col-span-2">{field("tagline", "Portal tagline", p.tagline)}</div>
              {field("planTitle", "Development plan title", p.planTitle)}
              {field("contactEmail", "Public contact email", p.contactEmail, { type: "email" })}
              {field("contactPhone", "Public contact phone", p.contactPhone)}
              {field("timezone", "Time zone (IANA)", p.timezone)}
              {field("currencyCode", "Currency code", p.currency.code, { placeholder: "ISO 4217" })}
              {field("currencySymbol", "Currency symbol", p.currency.symbol)}
              {field("currencyLocale", "Number locale", p.currency.locale, { placeholder: "e.g. en-GB" })}
              {field("currencyName", "Currency name", p.currency.name ?? "")}
              {field("fyStart", "Fiscal year starts in month (1-12)", String(p.fiscalYearStartMonth), { type: "number" })}
              <div className="flex gap-4">{field("primaryColor", "Primary colour", p.primaryColor, { type: "color" })}{field("accentColor", "Accent colour", p.accentColor, { type: "color" })}</div>
              <div><label className="label">Logo (PNG, JPEG, WebP or SVG)</label><input type="file" name="logo" accept="image/*" className="input" /></div>
              <div className="grid grid-cols-3 gap-2 md:col-span-2">{field("mapLat", "Map centre latitude", String(p.mapCenter.lat))}{field("mapLng", "Map centre longitude", String(p.mapCenter.lng))}{field("mapZoom", "Map zoom", String(p.mapCenter.zoom))}</div>
              <div className="md:col-span-2"><button className="btn-primary">Save and continue</button></div>
            </form>
          ) : step === 2 ? (
            <form action={setupGeography} className="space-y-4">
              <div>
                <label className="label">Admin hierarchy below the state (one level per line: key | label | plural)</label>
                <textarea name="levels" rows={4} className="input font-mono text-sm" defaultValue={s.areaLevels.map((l) => `${l.key} | ${l.label} | ${l.plural}`).join("\n")} />
                <p className="mt-1 text-xs muted">Example: <code>lga | LGA | LGAs</code>, then <code>ward | Ward | Wards</code>, then <code>community | Community | Communities</code>. Use any number of levels.</p>
              </div>
              <p className="text-sm">CSV columns: <code>code,name,parent_code,lat,lng</code> (parent_code empty for the top level). Currently {counts.areas} areas.</p>
              {s.areaLevels.slice(0, 4).map((l, i) => (
                <div key={l.key} className="grid gap-2 md:grid-cols-2">
                  <div><label className="label">{l.plural} CSV file</label><input type="file" name={`csv${i}`} accept=".csv,text/csv" className="input" /></div>
                  <div><label className="label">…or paste {l.plural} CSV</label><textarea name={`paste${i}`} rows={2} className="input font-mono text-xs" placeholder="code,name,parent_code,lat,lng" /></div>
                </div>
              ))}
              <button className="btn-primary">Save and continue</button>
            </form>
          ) : step === 3 ? (
            <form action={setupMdas} className="space-y-4">
              <p className="text-sm">Currently {counts.sectors} sectors and {counts.mdas} MDAs.</p>
              <div className="grid gap-2 md:grid-cols-2">
                <div><label className="label">Sectors CSV (code,name)</label><input type="file" name="sectorsCsv" accept=".csv" className="input" /><textarea name="sectorsPaste" rows={2} className="input mt-1 font-mono text-xs" placeholder="code,name" /></div>
                <div><label className="label">MDAs CSV (code,name,short_name,kind,sector_code)</label><input type="file" name="mdasCsv" accept=".csv" className="input" /><textarea name="mdasPaste" rows={2} className="input mt-1 font-mono text-xs" placeholder="code,name,short_name,kind,sector_code" /></div>
              </div>
              <div><label className="label">Economic classifications (code | name | kind)</label><textarea name="econ" rows={3} className="input font-mono text-sm" defaultValue={(await db.select().from(schema.econClasses)).map((e) => `${e.code} | ${e.name} | ${e.kind}`).join("\n")} /></div>
              <div><label className="label">Citizen report categories (one per line)</label><textarea name="categories" rows={5} className="input text-sm" defaultValue={s.citizenCategories.join("\n")} /></div>
              <button className="btn-primary">Save and continue</button>
            </form>
          ) : step === 4 ? (
            <form action={setupFiscalYears} className="space-y-4">
              <div><label className="label">Fiscal years (label | start YYYY-MM-DD | end | published?)</label><textarea name="years" rows={4} className="input font-mono text-sm" defaultValue={fys.map((f) => `${f.label} | ${f.startDate} | ${f.endDate} | ${f.published ? "published" : "internal"}`).join("\n")} /></div>
              <div><label className="label">Current fiscal year (label)</label><input name="current" className="input" defaultValue={fys.find((f) => f.isCurrent)?.label ?? ""} /></div>
              <button className="btn-primary">Save and continue</button>
            </form>
          ) : (
            <form action={setupFinish} className="space-y-3">
              <ul className="text-sm">
                <li>State: <b>{p.name || "not set"}</b> ({p.currency.code || "no currency"}, fiscal year starts month {p.fiscalYearStartMonth})</li>
                <li>{counts.areas} areas across {s.areaLevels.length} levels ({s.areaLevels.map((l) => l.plural).join(" › ")})</li>
                <li>{counts.sectors} sectors, {counts.mdas} MDAs, {counts.fys} fiscal years</li>
              </ul>
              {counts.admins ? <Notice>An administrator already exists. Finishing marks setup complete.</Notice> : (
                <div className="grid gap-3 md:grid-cols-2">
                  {field("username", "Admin username *", "", { required: true })}
                  {field("displayName", "Full name", "")}
                  {field("email", "Email", "", { type: "email" })}
                  {field("password", "Password (10+ characters) *", "", { type: "password", required: true })}
                </div>
              )}
              <button className="btn-primary">Finish setup</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
