import type { Lookups } from "@/lib/lookups";
import { saveContentAction } from "@/app/actions/ai";

const KINDS = ["news", "page", "mda_profile", "programme_description", "project_update", "evaluation_finding"];
export default function ContentForm({ c, lk, lockMda }: { c?: { id: string; title: string; body: string; kind: string; mdaId: string | null }; lk: Lookups; lockMda?: string | null }) {
  return (
    <form action={saveContentAction} className="space-y-2 text-sm">
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="sm:col-span-2"><label className="label">Title</label><input name="title" defaultValue={c?.title} required className="input" /></div>
        <div><label className="label">Type</label><select name="kind" defaultValue={c?.kind ?? "news"} className="input">{KINDS.map((k) => <option key={k} value={k}>{k.replace(/_/g, " ")}</option>)}</select></div>
      </div>
      <div><label className="label">MDA</label><select name="mdaId" defaultValue={lockMda ?? c?.mdaId ?? ""} disabled={!!lockMda} className="input"><option value="">None</option>{lk.mdas.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
      <div><label className="label">Body</label><textarea name="body" defaultValue={c?.body} rows={14} className="input" /></div>
      <button className="btn-primary btn-sm">Save draft</button>
    </form>
  );
}
