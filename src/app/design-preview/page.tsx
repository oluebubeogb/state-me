import Link from "next/link";
import { BookOpen, House, LayoutGrid, Route, Search } from "lucide-react";
import { IconChip } from "@/components/v2/ui";
import { IMG } from "@/components/v2/data";

const PAGES = [
  { href: "/design-preview/home", title: "Public home", note: "Hero image, projects near you, stories, photo strip, figures in plain words, report an issue.", icon: House, img: IMG.borehole },
  { href: "/design-preview/dashboard", title: "Executive dashboard", note: "Narrative brief with photo, icon KPI cards with captions, polished charts, stories from the field.", icon: LayoutGrid, img: IMG.officer },
  { href: "/design-preview/project", title: "Project page", note: "Edge-to-edge hero, before/after slider, photo timeline, story and pull quote.", icon: Route, img: IMG.roadAfter },
  { href: "/design-preview/story", title: "Story page", note: "Editorial layout, drop cap, pull quote, live figures that drill down, gallery.", icon: BookOpen, img: IMG.trader },
  { href: "/design-preview/search", title: "Site-wide search", note: "Command palette (⌘K) with an AI answer, cited sources and grouped results.", icon: Search, img: IMG.roadDuring },
];

export default function PreviewIndex() {
  return (
    <div className="mx-auto max-w-[1100px] px-5 py-14 md:py-20">
      <div className="eyebrow">Design preview</div>
      <h1 className="display mt-3 text-[40px] md:text-[56px]">A warmer, more visual M&E platform</h1>
      <p className="mt-4 max-w-[640px] text-[17px] ink2">Isolated preview pages using demo data and AI-generated illustrations. The live app is unchanged.</p>
      <div className="mt-10 grid gap-5 sm:grid-cols-2">
        {PAGES.map((p) => (
          <Link key={p.href} href={p.href} className="panel panel-lift group overflow-hidden">
            <div className="aspect-[16/9] overflow-hidden"><img src={p.img} alt="" className="img-cover transition duration-500 group-hover:scale-[1.03]" /></div>
            <div className="flex gap-4 p-5"><IconChip icon={p.icon} /><div><div className="serif text-[21px] font-semibold">{p.title}</div><p className="mt-1 text-[14.5px] ink2">{p.note}</p></div></div>
          </Link>
        ))}
      </div>
    </div>
  );
}
