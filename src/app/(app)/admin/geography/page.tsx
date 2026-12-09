import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { mustCan } from "@/lib/auth";
import { Card, PageHeader, Notice } from "@/components/ui";
import { importGeo, saveFiscalYear, saveMda } from "@/app/actions/admin";
import { Building2, CalendarDays, FileUp, Globe, MapPin } from "lucide-react";

export const metadata = { title: "Geography and MDAs" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  await mustCan("settings.manage");
  const sp = await searchParams;
  const { s, lk } = await pageCtx();
  const counts = await db.select({ level: schema.areas.level, n: sql<number>`count(*)::int` }).from(schema.areas).groupBy(schema.areas.level);
  return (
    <div>
      <PageHeader icon={Globe} title="Geography, MDAs and fiscal years" subtitle="Import lists from CSV at any time; rows are matched by code, so re-importing updates names." />
      {sp.msg && <div className="mb-3"><Notice tone="ok">{one(sp.msg)}</Notice></div>}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card icon={MapPin} tone="green" title="Admin areas">
          <ul className="mb-3 text-sm">{s.areaLevels.map((l, i) => <li key={l.key}>{l.plural}: <b>{counts.find((c) => c.level === i)?.n ?? 0}</b></li>)}</ul>
          <form action={importGeo} className="space-y-2 text-sm" encType="multipart/form-data">
            <input type="hidden" name="kind" value="areas" />
            <div className="grid grid-cols-2 gap-2"><div><label className="label">Level</label><select name="level" className="input py-1">{s.areaLevels.map((l, i) => <option key={l.key} value={i}>{l.plural}</option>)}</select></div><div><label className="label">CSV file</label><input type="file" name="file" accept=".csv,text/csv" className="input py-1" /></div></div>
            <div><label className="label">…or paste CSV (code,name,parent_code,lat,lng)</label><textarea name="paste" rows={3} className="input font-mono" /></div>
            <button className="btn-primary btn-sm">Import areas</button>
          </form>
        </Card>
        <Card icon={FileUp} tone="sky" title="Sectors and MDAs (CSV)">
          {(["sectors", "mdas"] as const).map((k) => (
            <form key={k} action={importGeo} className="mb-3 space-y-2 text-sm" encType="multipart/form-data">
              <input type="hidden" name="kind" value={k} />
              <label className="label">{k === "mdas" ? "MDAs: code,name,short_name,kind,sector_code" : "Sectors: code,name"}</label>
              <div className="flex gap-2"><input type="file" name="file" accept=".csv,text/csv" className="input py-1" /><button className="btn-soft btn-sm">Import</button></div>
            </form>
          ))}
        </Card>
        <Card icon={Building2} tone="sky" title={`MDAs (${lk.mdas.length})`} className="xl:col-span-2 overflow-x-auto">
          <table className="tbl"><thead><tr><th>Code</th><th>Name</th><th>Short</th><th>Kind</th><th>Sector</th><th /></tr></thead>
            <tbody>
              {lk.mdas.map((m) => (
                <tr key={m.id}><td colSpan={6}><form action={saveMda} className="grid grid-cols-[6rem_3fr_1fr_1fr_2fr_auto] gap-2 text-sm"><input type="hidden" name="id" value={m.id} /><input name="code" defaultValue={m.code} className="input py-1" /><input name="name" defaultValue={m.name} className="input py-1" /><input name="shortName" defaultValue={m.shortName ?? ""} className="input py-1" /><input name="kind" defaultValue={m.kind} className="input py-1" /><select name="sectorId" defaultValue={m.sectorId ?? ""} className="input py-1"><option value="">–</option>{lk.sectors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><button className="btn-soft btn-sm">Save</button></form></td></tr>
              ))}
              <tr><td colSpan={6}><form action={saveMda} className="grid grid-cols-[6rem_3fr_1fr_1fr_2fr_auto] gap-2 text-sm"><input name="code" placeholder="Code" className="input py-1" /><input name="name" placeholder="New MDA name" className="input py-1" /><input name="shortName" placeholder="Short" className="input py-1" /><input name="kind" defaultValue="ministry" className="input py-1" /><select name="sectorId" className="input py-1"><option value="">–</option>{lk.sectors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><button className="btn-primary btn-sm">Add</button></form></td></tr>
            </tbody></table>
        </Card>
        <Card icon={CalendarDays} tone="amber" title="Fiscal years">
          <table className="tbl mb-3"><thead><tr><th>Label</th><th>Start</th><th>End</th><th>Current</th><th>Public</th></tr></thead><tbody>{lk.fys.map((y) => <tr key={y.id}><td>{y.label}</td><td>{y.startDate}</td><td>{y.endDate}</td><td>{y.isCurrent ? "✓" : ""}</td><td>{y.published ? "✓" : ""}</td></tr>)}</tbody></table>
          <form action={saveFiscalYear} className="grid grid-cols-2 gap-2 text-sm">
            <div><label className="label">Label</label><input name="label" required className="input py-1" /></div><div className="flex items-end gap-3"><label><input type="checkbox" name="current" /> Current</label><label><input type="checkbox" name="published" /> Published</label></div>
            <div><label className="label">Start</label><input type="date" name="start" required className="input py-1" /></div><div><label className="label">End</label><input type="date" name="end" required className="input py-1" /></div>
            <div><button className="btn-primary btn-sm">Add / update</button></div>
          </form>
          <p className="mt-2 text-xs muted">Only published fiscal years appear on the public open-data pages.</p>
        </Card>
      </div>
    </div>
  );
}
