import type { Lookups } from "@/lib/lookups";
import { saveMeReportAction } from "@/app/actions/office";
import { MONTHS, PERIOD_LABEL, PERIOD_TYPES, type MeReport } from "@/lib/me-reports";

export default function MeReportForm({ r, lk, lockMda, defaultPublisher }: { r?: MeReport; lk: Lookups; lockMda?: string | null; defaultPublisher?: string }) {
  const y = new Date().getFullYear();
  return (
    <form action={saveMeReportAction} className="space-y-3 text-sm">
      {r && <input type="hidden" name="id" value={r.id} />}
      <div><label className="label">Title</label><input name="title" defaultValue={r?.title} required className="input" placeholder="e.g. Quarterly M&E report, Q2" /></div>
      <div className="grid gap-3 sm:grid-cols-4">
        <div><label className="label">Period type</label><select name="periodType" defaultValue={r?.periodType ?? "quarterly"} className="input">{PERIOD_TYPES.map((t) => <option key={t} value={t}>{PERIOD_LABEL[t]}</option>)}</select></div>
        <div><label className="label">Year</label><input name="year" type="number" min={1900} max={2999} defaultValue={r?.year ?? y} className="input" /></div>
        <div><label className="label">Quarter (quarterly)</label><select name="quarter" defaultValue={r?.quarter ?? ""} className="input"><option value="">–</option>{[1, 2, 3, 4].map((q) => <option key={q} value={q}>Q{q}</option>)}</select></div>
        <div><label className="label">Month (monthly)</label><select name="month" defaultValue={r?.month ?? ""} className="input"><option value="">–</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">MDA (optional)</label><select name="mdaId" defaultValue={lockMda ?? r?.mdaId ?? ""} disabled={!!lockMda} className="input"><option value="">Statewide</option>{lk.mdas.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
        <div><label className="label">Sector (optional)</label><select name="sectorId" defaultValue={r?.sectorId ?? ""} className="input"><option value="">All sectors</option>{lk.sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><label className="label">Publisher</label><input name="publisher" defaultValue={r?.publisher ?? defaultPublisher ?? ""} className="input" /></div>
      </div>
      <div><label className="label">Summary</label><textarea name="summary" defaultValue={r?.summary} rows={3} className="input" /></div>
      <div><label className="label">Highlights (one per line: value | label | optional note)</label><textarea name="highlights" defaultValue={r?.highlights.map((h) => [h.value, h.label, h.note].filter(Boolean).join(" | ")).join("\n")} rows={4} className="input" placeholder="82% | of quarterly releases spent | capital lines" /></div>
      <div><label className="label">Report body (blank line between paragraphs; ## for a heading, - for a list)</label><textarea name="body" defaultValue={r?.body} rows={16} className="input" /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Cover image (optional)</label><input type="file" name="cover" accept="image/jpeg,image/png,image/webp" className="input" /></div>
        <div><label className="label">PDF file (optional; otherwise generated from the text)</label><input type="file" name="pdf" accept="application/pdf" className="input" />{r?.fileName && <label className="mt-1 flex items-center gap-2 text-xs"><input type="checkbox" name="removePdf" />Remove {r.fileName}</label>}</div>
      </div>
      <button className="btn-primary btn-sm">Save draft</button>
    </form>
  );
}
