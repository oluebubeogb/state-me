"use client";
import { useState } from "react";
import { MoveHorizontal } from "lucide-react";

/** Drag (or tap the slider) to compare a before and an after photo of the same site. */
export default function BeforeAfter({ before, after, beforeLabel, afterLabel, ratio = "4/3", start = 50 }: { before: string; after: string; beforeLabel: string; afterLabel: string; ratio?: string; start?: number }) {
  const [v, setV] = useState(start);
  return (
    <div className="relative select-none overflow-hidden rounded-[inherit]" style={{ aspectRatio: ratio }}>
      <img src={after} alt={afterLabel} className="img-cover absolute inset-0" />
      <img src={before} alt={beforeLabel} className="img-cover absolute inset-0" style={{ clipPath: `inset(0 ${100 - v}% 0 0)` }} />
      <div className="pointer-events-none absolute inset-y-0" style={{ left: `${v}%` }}>
        <div className="absolute inset-y-0 -ml-px w-0.5 bg-white/90 shadow" />
        <div className="absolute top-1/2 -ml-6 -mt-6 flex h-12 w-12 items-center justify-center rounded-full bg-white text-[var(--ink)] shadow-lg"><MoveHorizontal size={20} /></div>
      </div>
      <span className="chip2 glass absolute left-3 top-3 text-[var(--ink)]">{beforeLabel}</span>
      <span className="chip2 absolute right-3 top-3 bg-[var(--brand)] text-white">{afterLabel}</span>
      <input type="range" min={0} max={100} value={v} onChange={(e) => setV(Number(e.target.value))} aria-label="Compare before and after" className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0" />
    </div>
  );
}
