import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireViewer } from "@/lib/auth";
import { pageCtx } from "@/lib/page";
import { createProject } from "@/app/actions/projects";
import { Card, PageHeader } from "@/components/ui";
import { HardHat } from "lucide-react";

export const metadata = { title: "New project" };
export default async function Page() {
  const v = await requireViewer("project.edit");
  const { s, lk } = await pageCtx();
  const contractors = await db.select().from(schema.contractors).orderBy(asc(schema.contractors.name));
  const indent = (lvl: number) => "\u00a0\u00a0".repeat(lvl);
  return (
    <div>
      <PageHeader icon={HardHat} title="New project" subtitle="Saved as a draft. Submit it for review and the M&E directorate publishes it." />
      <Card>
        <form action={createProject} className="grid gap-3 md:grid-cols-2">
          <div><label className="label">Code *</label><input name="code" required className="input" /></div>
          <div><label className="label">Title *</label><input name="title" required className="input" /></div>
          <div className="md:col-span-2"><label className="label">Description</label><textarea name="description" rows={3} className="input" /></div>
          <div><label className="label">MDA</label><select name="mdaId" className="input" defaultValue={v.actor.mdaId ?? ""} disabled={v.actor.role === "mda_officer"}>{lk.mdas.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
          <div><label className="label">Location ({s.areaLevels.map((l) => l.label).join(" › ")})</label><select name="areaId" className="input"><option value="">Statewide</option>{lk.areas.slice().sort((a, b) => a.path.localeCompare(b.path)).map((a) => <option key={a.id} value={a.id}>{indent(a.level)}{a.name}</option>)}</select></div>
          <div><label className="label">Contractor</label><select name="contractorId" className="input"><option value="">(none yet)</option>{contractors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label className="label">Contract sum ({s.profile.currency.code})</label><input name="contractSum" type="number" step="0.01" className="input" /></div>
          <div><label className="label">Start date</label><input name="startDate" type="date" className="input" /></div>
          <div><label className="label">End date</label><input name="endDate" type="date" className="input" /></div>
          <div><label className="label">Latitude</label><input name="lat" type="number" step="any" className="input" /></div>
          <div><label className="label">Longitude</label><input name="lng" type="number" step="any" className="input" /></div>
          <div><label className="label">Fiscal year</label><select name="fiscalYearId" className="input" defaultValue={lk.fys.find((y) => y.isCurrent)?.id}>{lk.fys.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}</select></div>
          <div className="flex items-end"><button className="btn-primary">Create draft</button></div>
        </form>
      </Card>
    </div>
  );
}
