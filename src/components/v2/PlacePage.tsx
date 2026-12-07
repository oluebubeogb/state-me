/** Public MDA / place page: photo hero, approved summary, stories, project cards with photos, then the drill-down dashboard. */
import Link from "next/link";
import { ArrowRight, Building2, HardHat, MapPin } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { projectRows } from "@/lib/explore";
import { projectRag } from "@/lib/budget-math";
import { coverFor, projectCovers } from "@/lib/media-access";
import { listStories } from "@/lib/stories";
import { toQuery, type Filters } from "@/lib/drill";
import Dashboard from "@/components/Dashboard";
import { PageSummary, StoryRow } from "./blocks";
import { SectionHead } from "./ui";
import { ProjectCard, ragKey } from "./ProjectCard";

export default async function PlacePage({ kind, id, title, eyebrow, sub, about }: { kind: "mda" | "area"; id: string; title: string; eyebrow: string; sub?: string; about?: React.ReactNode }) {
  const { s, lk } = await pageCtx();
  const fy = lk.fys.filter((y) => y.published).find((y) => y.isCurrent) ?? lk.fys.filter((y) => y.published).at(-1);
  const path = kind === "area" ? lk.areaById.get(id)?.path : undefined;
  const rows = (await projectRows({ publicOnly: true })).filter((p) => (kind === "mda" ? p.mda === id : (p.areaPath ?? "").startsWith(path ?? "~")));
  const top = [...rows].sort((a, b) => b.physicalProgress - a.physicalProgress).slice(0, 6);
  const [cover, covers, stories] = await Promise.all([coverFor(kind, id, true), projectCovers(top.map((p) => p.id), true), listStories({ publicOnly: true, mdaId: kind === "mda" ? id : undefined, areaPath: path, limit: 3, featuredFirst: true })]);
  const f: Filters = { [kind === "mda" ? "mda" : "area"]: id, ...(fy ? { fy: fy.id } : {}) };
  const Icon = kind === "mda" ? Building2 : MapPin;
  return (
    <>
      <section className="relative isolate">
        <div className="absolute inset-0 -z-10">{cover ? <img src={cover} alt="" className="img-cover" /> : <div className="h-full w-full bg-[linear-gradient(135deg,var(--brand-dark),var(--brand))]" />}<div className="shade absolute inset-0" /></div>
        <div className="mx-auto flex min-h-[360px] max-w-[1240px] flex-col justify-end px-5 pb-8 pt-24 md:min-h-[440px] md:px-8 md:pb-12">
          <span className="chip2 glass w-fit text-[var(--ink)]"><Icon size={13} />{eyebrow}</span>
          <h1 className="display mt-4 max-w-[900px] text-[36px] text-white md:text-[58px]">{title}</h1>
          {sub && <p className="mt-3 text-[15px] text-white/80">{sub}</p>}
        </div>
      </section>
      <div className="mx-auto max-w-[1240px] space-y-10 px-5 py-10 md:space-y-14 md:px-8 md:py-14">
        <PageSummary page={kind} id={id} publicOnly variant="split" />
        {about}
        {stories.length > 0 && <StoryRow stories={stories} publicOnly title={kind === "mda" ? "Stories about this MDA's work" : `Stories from ${title}`} allHref="/stories" />}
        {top.length > 0 && (
          <section>
            <SectionHead icon={HardHat} tone="green" eyebrow="Projects" title={`${rows.length} projects being tracked`} action={<Link href={`/open-data/explore/projects.count${toQuery({ [kind === "mda" ? "mda" : "area"]: id })}`} className="hidden items-center gap-1 text-[14px] font-medium text-[var(--brand)] md:flex">See all<ArrowRight size={16} /></Link>} />
            <div className="snap -mx-5 px-5 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0">
              {top.map((p) => <ProjectCard key={p.id} href={`/open-data/projects/${p.id}`} title={p.title} img={covers.get(p.id) ?? null} rag={ragKey(projectRag(p, s.rules), p.status)} place={p.areaId ? lk.areaById.get(p.areaId)?.name ?? "" : ""} progress={p.physicalProgress} className="w-[78vw] sm:w-[340px] md:w-auto" />)}
            </div>
          </section>
        )}
        <section><SectionHead eyebrow="The figures" title="Money and results" /><Dashboard f={f} base="/open-data/explore" publicMode /></section>
      </div>
    </>
  );
}
