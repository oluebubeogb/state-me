import type { Lookups } from "@/lib/lookups";
import { saveEvaluation } from "@/app/actions/results";

type E = { id?: string; title?: string; kind?: string; stage?: string; mdaId?: string | null; plannedStart?: string | null; plannedEnd?: string | null; tor?: string | null; findings?: string | null };
export default function EvaluationForm({ e = {}, lk }: { e?: E; lk: Lookups }) {
  return (
    <form action={saveEvaluation} className="grid gap-2 text-sm sm:grid-cols-2">
      {e.id && <input type="hidden" name="id" value={e.id} />}
      <div className="sm:col-span-2"><label className="label">Title</label><input name="title" defaultValue={e.title} required className="input" /></div>
      <div><label className="label">Type</label><select name="kind" defaultValue={e.kind ?? "process"} className="input">{["process", "outcome", "impact", "mid-term", "final", "rapid"].map((k) => <option key={k}>{k}</option>)}</select></div>
      <div><label className="label">Stage</label><select name="stage" defaultValue={e.stage ?? "planned"} className="input">{["planned", "tor", "fieldwork", "completed"].map((k) => <option key={k}>{k}</option>)}</select></div>
      <div><label className="label">MDA</label><select name="mdaId" defaultValue={e.mdaId ?? ""} className="input"><option value="">Cross-government</option>{lk.mdas.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
      <div className="grid grid-cols-2 gap-2"><div><label className="label">Start</label><input type="date" name="plannedStart" defaultValue={e.plannedStart ?? ""} className="input" /></div><div><label className="label">End</label><input type="date" name="plannedEnd" defaultValue={e.plannedEnd ?? ""} className="input" /></div></div>
      <div className="sm:col-span-2"><label className="label">Terms of reference</label><textarea name="tor" rows={5} defaultValue={e.tor ?? ""} className="input" /></div>
      <div className="sm:col-span-2"><label className="label">Findings</label><textarea name="findings" rows={6} defaultValue={e.findings ?? ""} className="input" /></div>
      <div><button className="btn-primary">Save</button></div>
    </form>
  );
}
