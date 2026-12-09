import Link from "next/link";
import { pageCtx, one, type Sp } from "@/lib/page";
import { mustCan } from "@/lib/auth";
import { Card, PageHeader, Notice } from "@/components/ui";
import { setupProfile } from "@/app/actions/setup";
import { saveRules } from "@/app/actions/admin";
import { setHeroAction } from "@/app/actions/stories";
import { getImagery, heroFor, publicPhotos } from "@/lib/imagery";
import { ImageIcon, Cog, Landmark, SlidersHorizontal } from "lucide-react";

export const metadata = { title: "Settings" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  await mustCan("settings.manage");
  const sp = await searchParams;
  const { s } = await pageCtx();
  const p = s.profile;
  const field = (name: string, label: string, value: string, type = "text") => <div><label className="label" htmlFor={name}>{label}</label><input id={name} name={name} defaultValue={value} type={type} className={type === "color" ? "h-10 w-20 rounded border border-slate-300" : "input"} /></div>;
  const r = s.rules;
  const [im, photos, heroes] = await Promise.all([getImagery(), publicPhotos(12), Promise.all((["home", "open_data", "stories"] as const).map((k) => heroFor(k)))]);
  return (
    <div>
      <PageHeader icon={Cog} title="Settings" subtitle="Everything that makes this deployment specific to one state lives here, not in the code." actions={<div className="flex gap-2"><Link href="/admin/geography" className="btn-soft btn-sm">Geography &amp; MDAs</Link><Link href="/admin/users" className="btn-soft btn-sm">Users</Link><Link href="/admin/ai" className="btn-soft btn-sm">AI</Link><Link href="/setup" className="btn-soft btn-sm">Setup wizard</Link></div>} />
      {sp.msg && <div className="mb-3"><Notice tone="ok">{one(sp.msg)}</Notice></div>}
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      <Card className="mb-4" title="Hero images" icon={ImageIcon} tone="sky" sub="The big photos on the public home, open data and stories pages. Without a choice, the latest approved site-visit photo is used. Public copies have location data removed.">
        <div className="grid gap-4 lg:grid-cols-3">
          {(["home", "open_data", "stories"] as const).map((slot, i) => (
            <form key={slot} action={setHeroAction} className="rounded-2xl bg-[var(--brand-mist)] p-3 text-sm" encType="multipart/form-data">
              <input type="hidden" name="slot" value={slot} />
              <div className="mb-2 font-semibold capitalize">{slot.replace("_", " ")} page {im.heroes[slot] ? "" : <span className="font-normal muted">(automatic)</span>}</div>
              <div className="mb-2 aspect-[16/9] overflow-hidden rounded-xl bg-white">{heroes[i] && <img src={heroes[i]!.url} alt="" className="img-cover" />}</div>
              <label className="label">Upload a new image</label><input type="file" name="file" accept="image/jpeg,image/png,image/webp" className="input" />
              <label className="label mt-2">…or pick a verified site photo</label><select name="mediaId" className="input" defaultValue={im.heroes[slot]?.mediaId ?? ""}><option value="">Automatic</option>{photos.map((p) => <option key={p.id} value={p.id}>{p.caption.slice(0, 60)}</option>)}</select>
              <label className="label mt-2">Caption</label><input name="caption" defaultValue={im.heroes[slot]?.caption ?? ""} className="input" placeholder="Photo: verified site visit, …" />
              <div className="mt-2 flex gap-2"><button className="btn-primary btn-sm">Save</button>{im.heroes[slot] && <button name="clear" value="1" className="btn-soft btn-sm">Use automatic</button>}</div>
            </form>
          ))}
        </div>
      </Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card icon={Landmark} title="State profile and branding">
          <form action={setupProfile} className="grid gap-3 text-sm md:grid-cols-2" encType="multipart/form-data">
            <input type="hidden" name="back" value="/admin/settings?msg=Profile%20saved" />
            {field("name", "State name", p.name)}{field("officialName", "Official name", p.officialName)}{field("shortName", "Short name", p.shortName)}{field("country", "Country", p.country)}
            {field("executiveTitle", "Chief executive title", p.executiveTitle)}{field("meUnitName", "M&E office name", p.meUnitName)}{field("meUnitShort", "Short office label (header)", p.meUnitShort ?? "")}{field("meUnitCompact", "Extra-short office label (tight header)", p.meUnitCompact ?? "")}
            <div className="md:col-span-2">{field("tagline", "Portal tagline", p.tagline)}</div>
            {field("planTitle", "Development plan title", p.planTitle)}{field("contactEmail", "Public contact email", p.contactEmail, "email")}{field("contactPhone", "Public contact phone", p.contactPhone)}{field("timezone", "Time zone (IANA)", p.timezone)}
            {field("currencyCode", "Currency code", p.currency.code)}{field("currencySymbol", "Currency symbol", p.currency.symbol)}{field("currencyLocale", "Number locale", p.currency.locale)}{field("currencyName", "Currency name", p.currency.name ?? "")}
            {field("fyStart", "Fiscal year start month", String(p.fiscalYearStartMonth), "number")}
            <div className="flex gap-4">{field("primaryColor", "Primary colour", p.primaryColor, "color")}{field("accentColor", "Accent colour", p.accentColor, "color")}</div>
            <div className="md:col-span-2 flex items-center gap-3"><img src="/brand/logo" alt="Current logo" className="h-12 w-12 rounded bg-white object-contain" /><div className="flex-1"><label className="label">Replace logo</label><input type="file" name="logo" accept="image/*" className="input" /></div></div>
            <div className="grid grid-cols-3 gap-2 md:col-span-2">{field("mapLat", "Map centre lat", String(p.mapCenter.lat))}{field("mapLng", "Map centre lng", String(p.mapCenter.lng))}{field("mapZoom", "Map zoom", String(p.mapCenter.zoom))}</div>
            <div><button className="btn-primary btn-sm">Save profile</button></div>
          </form>
        </Card>
        <Card icon={SlidersHorizontal} tone="violet" title="Rules, categories and hierarchy">
          <form action={saveRules} className="grid gap-3 text-sm md:grid-cols-2">
            {field("ragGreenGap", "RAG green: progress gap ≤ (points)", String(r.ragGreenGap), "number")}{field("ragAmberGap", "RAG amber: gap ≤ (points)", String(r.ragAmberGap), "number")}
            {field("stalledDays", "Stalled after (days without progress)", String(r.stalledDays), "number")}{field("spendProgressGap", "Anomaly: spend% − progress% above", String(r.spendProgressGap), "number")}
            {field("citizenRateLimitPerHour", "Citizen reports per connection per hour", String(r.citizenRateLimitPerHour), "number")}{field("uploadMaxMb", "Upload size limit (MB)", String(r.uploadMaxMb), "number")}
            <div className="md:col-span-2"><label className="label">Citizen report categories (one per line)</label><textarea name="categories" rows={6} className="input" defaultValue={s.citizenCategories.join("\n")} /></div>
            <div className="md:col-span-2"><label className="label">Admin hierarchy levels (key | label | plural)</label><textarea name="levels" rows={3} className="input font-mono" defaultValue={s.areaLevels.map((l) => `${l.key} | ${l.label} | ${l.plural}`).join("\n")} /></div>
            <div><button className="btn-primary btn-sm">Save rules</button></div>
          </form>
        </Card>
      </div>
    </div>
  );
}
