import Link from "next/link";
import { CircleCheck, CircleAlert, CircleDashed, HardHat, MapPin, TriangleAlert } from "lucide-react";
import type { Rag } from "@/lib/budget-math";
import { IconChip } from "./ui";

export const RAG_CHIP: Record<Rag | "done", { tone: string; label: string; icon: typeof CircleCheck }> = {
  green: { tone: "green", label: "On track", icon: CircleCheck }, amber: { tone: "amber", label: "At risk", icon: CircleAlert },
  red: { tone: "red", label: "Behind schedule", icon: TriangleAlert }, grey: { tone: "slate", label: "Not yet rated", icon: CircleDashed },
  done: { tone: "green", label: "Completed", icon: CircleCheck },
};
export const ragKey = (rag: Rag, status: string): Rag | "done" => (status === "completed" ? "done" : rag);

export function RagChip({ rag, className = "" }: { rag: Rag | "done"; className?: string }) {
  const c = RAG_CHIP[rag]; const I = c.icon;
  return <span className={`chip2 tone-${c.tone} ${className}`}><I size={13} />{c.label}</span>;
}

export function ProjectCard({ href, title, img, rag, place, progress, className = "" }: { href: string; title: string; img: string | null; rag: Rag | "done"; place: string; progress: number; className?: string }) {
  return (
    <Link href={href} className={`panel panel-lift group block overflow-hidden ${className}`}>
      <div className="relative aspect-[4/3] overflow-hidden bg-[var(--brand-mist)]">
        {img ? <img src={img} alt="" className="img-cover transition duration-500 group-hover:scale-[1.03]" loading="lazy" /> : <div className="flex h-full items-center justify-center"><IconChip icon={HardHat} size={56} /></div>}
        <RagChip rag={rag} className="absolute left-3 top-3" />
      </div>
      <div className="p-5">
        <h3 className="serif line-clamp-2 text-[17px] font-semibold leading-snug">{title}</h3>
        <div className="mt-3 flex items-center gap-3 text-[13px] muted2">{place && <span className="flex min-w-0 items-center gap-1 truncate"><MapPin size={13} />{place}</span>}<span className="ml-auto font-medium text-[var(--ink)]">{Math.round(progress)}% built</span></div>
        <div className="bar-track mt-2"><div className="bar-fill" style={{ width: `${Math.min(100, progress)}%`, background: RAG_CHIP[rag].tone === "red" ? "#d64545" : RAG_CHIP[rag].tone === "amber" ? "#e39a1b" : "#12a26b" }} /></div>
      </div>
    </Link>
  );
}
