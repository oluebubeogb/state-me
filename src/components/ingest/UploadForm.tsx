import { pageCtx } from "@/lib/page";
import { uploadAction } from "@/app/actions/ingest";
import { TABLE_TARGETS, TARGET_LABEL } from "@/lib/ingest/targets";

export default async function UploadForm({ intent = "auto" }: { intent?: string }) {
  const { s, lk, v } = await pageCtx();
  const ownMda = v?.actor.role === "mda_officer" ? v.actor.mdaId : null;
  return (
    <form action={uploadAction} className="grid gap-3 md:grid-cols-2" encType="multipart/form-data">
      <div className="md:col-span-2"><label className="label">File (CSV, XLSX, XLS, PDF or DOCX, up to {s.rules.uploadMaxMb} MB)</label><input type="file" name="file" required accept=".csv,.xlsx,.xls,.pdf,.docx" className="input" /></div>
      <div><label className="label">What is in it?</label><select name="intent" defaultValue={intent} className="input"><option value="auto">Let the system decide</option>{TABLE_TARGETS.map((t) => <option key={t} value={t}>Table of {TARGET_LABEL[t].toLowerCase()}</option>)}<option value="narrative">Narrative document (report, plan, memo)</option></select></div>
      <div><label className="label">Visibility of the source file</label><select name="visibility" defaultValue="private" className="input"><option value="private">Private: staff in scope only</option><option value="public">Public: downloadable on open-data pages</option></select></div>
      <div><label className="label">MDA</label><select name="mdaId" defaultValue={ownMda ?? ""} disabled={!!ownMda} className="input"><option value="">(none / statewide)</option>{lk.mdas.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
      <div><label className="label">Fiscal year (for budget tables)</label><select name="fiscalYearId" defaultValue={lk.fys.find((y) => y.isCurrent)?.id ?? ""} className="input">{lk.fys.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}</select></div>
      <div><label className="label">{s.areaLevels[0]?.label} (optional)</label><select name="areaId" className="input"><option value="">(none)</option>{lk.areas.filter((a) => a.level === 0).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
      <div className="flex items-end"><button className="btn-primary">Upload and extract</button></div>
      <p className="text-xs muted md:col-span-2">Nothing is written to the main tables until a person reviews each proposed record. Approved records start as drafts.</p>
    </form>
  );
}
