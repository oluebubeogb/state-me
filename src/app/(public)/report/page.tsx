import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { PageHeader } from "@/components/ui";
import ReportForm from "@/components/ReportForm";
import { Megaphone } from "lucide-react";

export const metadata = { title: "Report an issue" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  const { s, lk } = await pageCtx();
  const projects = await db.select({ id: schema.projects.id, code: schema.projects.code, title: schema.projects.title }).from(schema.projects).where(eq(schema.projects.lifecycle, "published")).orderBy(asc(schema.projects.code));
  const areas = lk.areas.filter((a) => a.level <= 1).sort((a, b) => a.path.localeCompare(b.path)).map((a) => ({ id: a.id, label: a.level ? `  · ${a.name}` : a.name }));
  const lbl = [s.areaLevels[0]?.label, s.areaLevels[1]?.label].filter(Boolean).join(" / ") || "Area";
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader icon={Megaphone} title="Report an issue" subtitle={<>Tell the {s.profile.meUnitName} about a project, a public service or a problem in your community. No account needed.</>} />
      <ReportForm categories={s.citizenCategories} projects={projects.map((p) => ({ id: p.id, label: `${p.code} · ${p.title}` }))} areas={areas} areaLabel={lbl} initialProject={one(sp.project) || undefined} maxMb={s.rules.uploadMaxMb} />
    </div>
  );
}
