"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { submitPublicReport, type PublicReportState } from "@/app/actions/feedback";

interface Opt { id: string; label: string }
export default function ReportForm({ categories, projects, areas, areaLabel, initialProject, maxMb }: { categories: string[]; projects: Opt[]; areas: Opt[]; areaLabel: string; initialProject?: string; maxMb: number }) {
  const [state, act, pending] = useActionState<PublicReportState, FormData>(submitPublicReport, {});
  const started = useRef(0);
  const elapsedRef = useRef<HTMLInputElement>(null);
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [locMsg, setLocMsg] = useState("");
  const [follow, setFollow] = useState(false);
  useEffect(() => { started.current = Date.now(); }, []);
  if (state.ok) return (
    <div className="card p-6 text-center">
      <h2>Thank you, your report was received</h2>
      <p className="mt-2">Your tracking code is</p>
      <div className="my-3 font-mono text-[18px] font-bold tracking-widest text-brand">{state.code}</div>
      <p className="text-sm muted">Keep this code. Use it on the <a href={`/track?code=${state.code}`}>track page</a> to follow what happens next.</p>
    </div>
  );
  const locate = () => {
    if (!navigator.geolocation) return setLocMsg("Location is not available on this device.");
    setLocMsg("Finding your location…");
    navigator.geolocation.getCurrentPosition((p) => { setLoc({ lat: p.coords.latitude, lng: p.coords.longitude }); setLocMsg(""); }, () => setLocMsg("Could not get your location. You can still choose the area below."), { enableHighAccuracy: true, timeout: 15000 });
  };
  return (
    <form action={act} onSubmit={() => { if (elapsedRef.current) elapsedRef.current.value = String(Math.round((Date.now() - started.current) / 1000)); }} className="card space-y-4 p-5" encType="multipart/form-data">
      {state.error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{state.error}</div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="category">What is it about? *</label><select id="category" name="category" required className="input"><option value="">Choose…</option>{categories.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label className="label" htmlFor="projectId">Government project (if any)</label><select id="projectId" name="projectId" defaultValue={initialProject ?? ""} className="input"><option value="">Not about a specific project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></div>
      </div>
      <div><label className="label" htmlFor="title">Short title *</label><input id="title" name="title" required minLength={4} maxLength={140} className="input" placeholder="e.g. Borehole not working" /></div>
      <div><label className="label" htmlFor="description">What did you see? *</label><textarea id="description" name="description" required minLength={10} maxLength={4000} rows={5} className="input" placeholder="Describe the problem, where it is and since when. You can write in any language." /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="areaId">{areaLabel}</label><select id="areaId" name="areaId" className="input"><option value="">Choose…</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></div>
        <div><label className="label">Exact location</label><div className="flex items-center gap-2"><button type="button" onClick={locate} className="btn-soft">Use my location</button><span className="text-xs muted">{loc ? `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}` : locMsg}</span></div>{loc && <><input type="hidden" name="lat" value={loc.lat} /><input type="hidden" name="lng" value={loc.lng} /></>}</div>
      </div>
      <div><label className="label" htmlFor="photos">Photos (up to 3, {maxMb} MB each)</label><input id="photos" name="photos" type="file" accept="image/*" multiple className="input" /></div>
      <fieldset className="rounded-lg border border-slate-200 p-3">
        <legend className="px-1 text-sm font-semibold">Your details (optional)</legend>
        <p className="mb-2 text-xs muted">You can report anonymously. Your contact details are never published.</p>
        <div className="grid gap-3 sm:grid-cols-3"><input name="reporterName" placeholder="Name" className="input" /><input name="phone" placeholder="Phone" className="input" /><input name="email" type="email" placeholder="Email" className="input" /></div>
        <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" name="wantsFollowUp" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Send me updates about this report</label>
      </fieldset>
      <div aria-hidden="true" className="absolute -left-[10000px] h-0 w-0 overflow-hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <input type="hidden" name="elapsed" defaultValue="" ref={elapsedRef} />
      <button className="btn-primary w-full sm:w-auto" disabled={pending}>{pending ? "Sending…" : "Send report"}</button>
    </form>
  );
}
