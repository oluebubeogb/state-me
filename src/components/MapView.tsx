"use client";
import { useEffect, useRef } from "react";
import type { Map as LMap } from "leaflet";

export interface MapPoint { id: string; lat: number; lng: number; title: string; sub: string; color: string; href: string; /** Public thumbnail: shown as a round photo pin. */ thumb?: string | null }
export interface MapBubble { id: string; lat: number; lng: number; label: string; count: number; href: string }

/**
 * Leaflet + OpenStreetMap. Zoomed out, projects are grouped into one bubble per top-level area; clicking a
 * bubble opens the breakdown for that area (drill-down). Zoomed in, individual project markers appear.
 */
export default function MapView({ points, bubbles, center, height = 520, bubbleZoom = 9 }: { points: MapPoint[]; bubbles: MapBubble[]; center: { lat: number; lng: number; zoom: number }; height?: number; bubbleZoom?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current || map.current) return;
      const m = L.map(el.current, { scrollWheelZoom: false }).setView([center.lat, center.lng], center.zoom);
      map.current = m;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap contributors" }).addTo(m);
      const popup = (p: MapPoint) => `${p.thumb ? `<img src="${esc(p.thumb)}" alt="" style="width:220px;height:130px;object-fit:cover;border-radius:12px;margin-bottom:6px"/>` : ""}<b>${esc(p.title)}</b><br/>${esc(p.sub)}<br/><a href="${esc(p.href)}">Open project →</a>`;
      const markers = L.layerGroup(points.map((p) => p.thumb
        ? L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "", html: `<div style="width:42px;height:42px;margin-left:-21px;margin-top:-21px;border-radius:9999px;border:3px solid ${p.color};box-shadow:0 4px 12px rgba(0,0,0,.3);background:#fff url('${esc(p.thumb)}') center/cover"></div>` }), title: p.title }).bindPopup(popup(p))
        : L.circleMarker([p.lat, p.lng], { radius: 7, color: "#fff", weight: 2, fillColor: p.color, fillOpacity: 0.95 }).bindPopup(popup(p))));
      const max = Math.max(1, ...bubbles.map((b) => b.count));
      const bub = L.layerGroup(bubbles.map((b) => {
        const r = 14 + 22 * Math.sqrt(b.count / max);
        const icon = L.divIcon({ className: "", html: `<div title="${esc(b.label)}: ${b.count} projects. Click for the breakdown" style="width:${r * 2}px;height:${r * 2}px;margin-left:-${r}px;margin-top:-${r}px;border-radius:9999px;background:var(--brand);opacity:.88;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);cursor:pointer">${b.count}</div>` });
        return L.marker([b.lat, b.lng], { icon, title: b.label }).on("click", () => { window.location.href = b.href; });
      }));
      const sync = () => { if (m.getZoom() >= bubbleZoom || !bubbles.length) { m.removeLayer(bub); markers.addTo(m); } else { m.removeLayer(markers); bub.addTo(m); } };
      m.on("zoomend", sync);
      sync();
      if (points.length) { const b = L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])); m.fitBounds(b.pad(0.15), { maxZoom: Math.max(center.zoom, 8) }); sync(); }
    })();
    return () => { cancelled = true; map.current?.remove(); map.current = null; };
  }, [points, bubbles, center, bubbleZoom]);
  return (<><link rel="stylesheet" href="/vendor/leaflet/leaflet.css" /><div ref={el} style={{ height }} className="w-full overflow-hidden rounded-[20px] shadow-[var(--shadow-sm)]" /></>);
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
