import { pageCtx } from "@/lib/page";
import type { Filters } from "@/lib/drill";

/** GET form: the same filter params every view and drill-down understands. */
export default async function FilterBar({ f, action, show = ["fy", "mda", "area"] }: { f: Filters; action: string; show?: ("fy" | "mda" | "sector" | "area" | "status")[] }) {
  const { s, lk } = await pageCtx();
  const top = lk.areas.filter((a) => a.level === 0);
  return (
    <form action={action} className="mb-4 flex flex-wrap items-end gap-2 text-sm">
      {show.includes("fy") && <div><label className="label">Fiscal year</label><select name="fy" defaultValue={f.fy ?? ""} className="input py-1.5"><option value="">All years</option>{lk.fys.map((y) => <option key={y.id} value={y.id}>{y.label}{y.isCurrent ? " (current)" : ""}</option>)}</select></div>}
      {show.includes("sector") && <div><label className="label">Sector</label><select name="sector" defaultValue={f.sector ?? ""} className="input py-1.5"><option value="">All sectors</option>{lk.sectors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>}
      {show.includes("mda") && <div><label className="label">MDA</label><select name="mda" defaultValue={f.mda ?? ""} className="input max-w-56 py-1.5"><option value="">All MDAs</option>{lk.mdas.map((m) => <option key={m.id} value={m.id}>{m.shortName ?? m.name}</option>)}</select></div>}
      {show.includes("area") && <div><label className="label">{s.areaLevels[0]?.label}</label><select name="area" defaultValue={f.area ?? ""} className="input py-1.5"><option value="">All {s.areaLevels[0]?.plural}</option>{top.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>}
      {show.includes("status") && <div><label className="label">Status</label><select name="status" defaultValue={f.status ?? ""} className="input py-1.5"><option value="">Any status</option>{["planned", "ongoing", "completed", "suspended", "abandoned"].map((x) => <option key={x} value={x}>{x}</option>)}</select></div>}
      <button className="btn-primary">Apply</button>
    </form>
  );
}
