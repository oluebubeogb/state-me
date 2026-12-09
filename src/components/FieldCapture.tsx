"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, Smartphone } from "lucide-react";
import { IconChip } from "@/components/v2/ui";

interface Proj { id: string; code: string; title: string; lat: number | null; lng: number | null; area: string | null; progress: number }
interface Photo { name: string; type: string; blob: Blob; lat: number | null; lng: number | null; takenAt: string }
interface Draft { clientId: string; projectId: string; projectLabel: string; visitedAt: string; lat: number | null; lng: number | null; accuracyM: number | null; physicalProgress: number | null; observations: string; issues: string; rating: string; photos: Photo[]; status: "queued" | "syncing" | "synced" | "error"; error?: string }

const DB = "sme-field", STORE = "visits";
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "clientId" }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function all(): Promise<Draft[]> { const d = await idb(); return new Promise((res) => { const q = d.transaction(STORE).objectStore(STORE).getAll(); q.onsuccess = () => res(q.result as Draft[]); }); }
async function put(x: Draft) { const d = await idb(); return new Promise<void>((res) => { const t = d.transaction(STORE, "readwrite"); t.objectStore(STORE).put(x); t.oncomplete = () => res(); }); }
async function del(id: string) { const d = await idb(); return new Promise<void>((res) => { const t = d.transaction(STORE, "readwrite"); t.objectStore(STORE).delete(id); t.oncomplete = () => res(); }); }
function subscribeOnline(cb: () => void) { window.addEventListener("online", cb); window.addEventListener("offline", cb); return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); }; }

/** Offline-first site visit capture. Drafts (with photos and GPS) live in IndexedDB until they sync. */
export default function FieldCapture({ initialProject }: { initialProject?: string }) {
  const [projects, setProjects] = useState<Proj[]>([]);
  const [queue, setQueue] = useState<Draft[]>([]);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const syncRef = useRef<() => Promise<void>>(async () => {});
  const [gps, setGps] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [gpsMsg, setGpsMsg] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [projectId, setProjectId] = useState(initialProject ?? "");
  const [msg, setMsg] = useState("");

  const refresh = useCallback(async () => setQueue((await all()).sort((a, b) => b.visitedAt.localeCompare(a.visitedAt))), []);
  useEffect(() => {
    const on = () => { void syncRef.current(); };
    window.addEventListener("online", on);
    fetch("/api/field/projects").then((r) => r.json()).then((j) => { setProjects(j.projects); localStorage.setItem("sme-field-projects", JSON.stringify(j.projects)); })
      .catch(() => setProjects(JSON.parse(localStorage.getItem("sme-field-projects") ?? "[]")));
    all().then((q) => setQueue(q.sort((a, b) => b.visitedAt.localeCompare(a.visitedAt))));
    return () => window.removeEventListener("online", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const locate = () => {
    if (!navigator.geolocation) { setGpsMsg("This device has no GPS."); return; }
    setGpsMsg("Getting location…");
    navigator.geolocation.getCurrentPosition((p) => { setGps({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }); setGpsMsg(""); },
      (e) => setGpsMsg(`Location failed: ${e.message}`), { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
  };

  const addPhotos = (files: FileList | null) => {
    if (!files) return;
    const now = new Date().toISOString();
    setPhotos((ps) => [...ps, ...Array.from(files).map((f) => ({ name: f.name, type: f.type || "image/jpeg", blob: f as Blob, lat: gps?.lat ?? null, lng: gps?.lng ?? null, takenAt: now }))]);
  };

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const p = projects.find((x) => x.id === projectId);
    if (!p) { setMsg("Choose a project."); return; }
    const d: Draft = { clientId: crypto.randomUUID(), projectId, projectLabel: `${p.code} · ${p.title}`, visitedAt: new Date().toISOString(), lat: gps?.lat ?? null, lng: gps?.lng ?? null, accuracyM: gps?.acc ?? null,
      physicalProgress: fd.get("progress") ? Number(fd.get("progress")) : null, observations: String(fd.get("observations") ?? ""), issues: String(fd.get("issues") ?? ""), rating: String(fd.get("rating") ?? ""), photos, status: "queued" };
    await put(d);
    setPhotos([]); e.currentTarget.reset(); setMsg("Saved on this device."); await refresh();
    if (navigator.onLine) await syncAll();
  };

  const syncOne = async (d: Draft) => {
    await put({ ...d, status: "syncing" });
    const fd = new FormData();
    const { photos: ph, status, error, projectLabel, ...meta } = d; void status; void error; void projectLabel;
    fd.set("meta", JSON.stringify({ ...meta, photos: ph.map((x) => ({ name: x.name, type: x.type, lat: x.lat, lng: x.lng, takenAt: x.takenAt })) }));
    ph.forEach((x, i) => fd.append(`photo${i}`, x.blob, x.name));
    try {
      const r = await fetch("/api/field/sync", { method: "POST", body: fd });
      if (!r.ok) throw new Error((await r.json().catch(() => ({ error: r.statusText }))).error ?? r.statusText);
      await put({ ...d, status: "synced", photos: [] });
    } catch (e) { await put({ ...d, status: "error", error: (e as Error).message }); }
  };
  const syncAll = async () => { for (const d of await all()) if (d.status !== "synced") await syncOne(d); await refresh(); };
  useEffect(() => { syncRef.current = syncAll; });
  const clearSynced = async () => { for (const d of await all()) if (d.status === "synced") await del(d.clientId); await refresh(); };

  const sel = projects.find((p) => p.id === projectId);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <form onSubmit={save} className="card space-y-3 p-4">
        <div className="flex items-center justify-between"><div className="flex items-center gap-3"><IconChip icon={Camera} tone="brand" size={34} /><h2>New site visit</h2></div><span className={`chip ${online ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>{online ? "Online" : "Offline: saving on device"}</span></div>
        <div><label className="label">Project</label><select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="input" required><option value="">Choose…</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.title}</option>)}</select>{sel && <p className="mt-1 text-xs muted">{sel.area} · last verified progress {Math.round(sel.progress)}%</p>}</div>
        <div><label className="label">GPS location</label><div className="flex items-center gap-2"><button type="button" onClick={locate} className="btn-soft">Capture GPS</button><span className="text-sm">{gps ? `${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} (±${Math.round(gps.acc)} m)` : gpsMsg || "Not captured"}</span></div></div>
        <div><label className="label">Physical progress observed (%)</label><input name="progress" type="number" min={0} max={100} className="input" /></div>
        <div><label className="label">Observations</label><textarea name="observations" rows={3} className="input" required /></div>
        <div><label className="label">Issues / risks</label><textarea name="issues" rows={2} className="input" /></div>
        <div><label className="label">Quality rating</label><select name="rating" className="input"><option value="">–</option><option value="good">Good</option><option value="fair">Fair</option><option value="poor">Poor</option></select></div>
        <div><label className="label">Photos (tagged with the GPS fix)</label><input type="file" accept="image/*" capture="environment" multiple onChange={(e) => addPhotos(e.target.files)} className="input" /><p className="mt-1 text-xs muted">{photos.length} photo(s) attached</p></div>
        <button className="btn-primary w-full">Save visit</button>
        {msg && <p className="text-sm text-emerald-700">{msg}</p>}
      </form>
      <div className="card p-4">
        <div className="mb-2 flex items-center justify-between"><div className="flex items-center gap-3"><IconChip icon={Smartphone} tone="slate" size={34} /><h2>On this device ({queue.length})</h2></div><div className="flex gap-2"><button onClick={syncAll} className="btn-primary btn-sm" disabled={!online}>Sync now</button><button onClick={clearSynced} className="btn-soft btn-sm">Clear synced</button></div></div>
        {!queue.length && <p className="text-sm muted">No visits saved yet. Visits saved offline sync automatically when you are back online.</p>}
        <ul className="space-y-2">{queue.map((d) => <li key={d.clientId} className="rounded-lg border border-slate-200 p-2 text-sm"><div className="flex justify-between gap-2"><b className="truncate">{d.projectLabel}</b><span className={`chip ${d.status === "synced" ? "bg-emerald-100 text-emerald-800" : d.status === "error" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900"}`}>{d.status}</span></div><div className="text-xs muted">{new Date(d.visitedAt).toLocaleString()} · {d.physicalProgress ?? "–"}% · {d.photos.length} photo(s) · {d.lat ? "GPS ✓" : "no GPS"}</div>{d.error && <div className="text-xs text-red-700">{d.error}</div>}</li>)}</ul>
      </div>
    </div>
  );
}
