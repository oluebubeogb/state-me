import { and, eq, ilike, like, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { StaffChrome } from "@/components/v2/Chrome";
import { PreviewBanner } from "@/components/v2/ui";
import { IMG, previewProject } from "@/components/v2/data";
import type { SearchData } from "@/components/v2/SearchPalette";
import { pageCtx } from "@/lib/page";
import { measureTotal } from "@/lib/explore";
import { toQuery } from "@/lib/drill";

/**
 * Search preview: the palette opened over the executive dashboard with a plain-language question.
 * Results here come from a few direct queries purely to fill the design with real demo records;
 * the real backend (full-text + embeddings, role-aware) is planned in NOTES-build.md.
 */
export default async function SearchPreview() {
  const { s, lk, money } = await pageCtx();
  const p = await previewProject();
  const lga = lk.areas.find((a) => a.id === (p?.area?.path ?? "").split("/").filter(Boolean)[0]) ?? lk.areas.find((a) => a.level === 0);
  const sector = p?.p.sectorId ?? undefined;
  const f = { ...(lga ? { area: lga.id } : {}), ...(sector ? { sector } : {}) };
  const o = { publicOnly: false, base: "internal" as const };
  const [paid, contract, n] = await Promise.all([measureTotal("projects.paid", f, s, lk, o), measureTotal("projects.contract", f, s, lk, o), measureTotal("projects.count", f, s, lk, o)]);
  const projects = lga && sector ? await db.select({ id: schema.projects.id, code: schema.projects.code, title: schema.projects.title, progress: schema.projects.physicalProgress, status: schema.projects.status }).from(schema.projects).innerJoin(schema.areas, eq(schema.areas.id, schema.projects.areaId)).where(and(eq(schema.projects.sectorId, sector), like(schema.areas.path, `${lga.path}%`))).limit(4) : [];
  const lines = await db.select({ id: schema.budgetLines.id, code: schema.budgetLines.code, d: schema.budgetLines.description, rev: schema.budgetLines.revised }).from(schema.budgetLines).where(ilike(schema.budgetLines.description, "%road%")).limit(2);
  const reports = await db.select({ id: schema.citizenReports.id, title: schema.citizenReports.title, code: schema.citizenReports.trackingCode, status: schema.citizenReports.status }).from(schema.citizenReports).where(or(ilike(schema.citizenReports.title, "%road%"), ilike(schema.citizenReports.title, "%drain%"))).limit(2);
  const files = await db.select().from(schema.sourceFiles).limit(2);
  const wards = lga ? lk.areas.filter((a) => a.parentId === lga.id).slice(0, 2) : [];
  const roadInd = lk.indicators.find((i) => /road/i.test(i.name));
  const thumbs = [IMG.roadAfter, IMG.roadDuring, IMG.officer, IMG.roadBefore];
  const q = (m: string, x: Record<string, string> = {}, by?: string) => `/explore/${m}${toQuery(x, { by })}`;
  const top = projects[0];
  const data: SearchData = {
    query: `How much has been spent on roads in ${lga?.name ?? "my area"}?`,
    answer: {
      question: "",
      parts: [
        `In ${lga?.name}, contractors on `, { text: `${n} road and bridge projects`, href: q("projects.count", f) }, " have been paid ", { text: money(paid), href: q("projects.paid", f) },
        " so far, out of ", { text: money(contract), href: q("projects.contract", f) }, " in signed contracts. ",
        ...(top ? [`The biggest is ${top.title}, which officers have verified as `, { text: `${Math.round(top.progress)}% built`, href: `/projects/${top.id}` }, "."] : []),
      ],
      sources: [
        ...(top ? [{ label: `${top.code} · ${top.title}`, href: `/projects/${top.id}`, kind: "project" as const }] : []),
        { label: `Payments to contractors · ${lga?.name}`, href: q("projects.paid", f, "record"), kind: "budget" },
        { label: `${files[0]?.filename ?? "Projects pipeline"} · row 12`, href: files[0] ? `/sources/${files[0].id}` : "/ingest", kind: "document" },
      ],
      drills: [{ label: "Break down by project", href: q("projects.paid", f, "record") }, { label: `By ${s.areaLevels[1]?.label ?? "ward"}`, href: q("projects.paid", f, "area") }],
    },
    groups: [
      { key: "project", label: "Projects", total: projects.length, items: projects.map((x, i) => ({ title: x.title, sub: `${x.code} · ${Math.round(x.progress)}% built · ${x.status}`, href: `/projects/${x.id}`, thumb: thumbs[i % thumbs.length], tag: "Project" })) },
      { key: "place", label: "Places", total: 1 + wards.length, items: [lga, ...wards].filter(Boolean).map((a) => ({ title: a!.name, sub: `${s.areaLevels[a!.level]?.label ?? "Area"} · projects, budget and reports here`, href: q("projects.count", { area: a!.id }), tag: s.areaLevels[a!.level]?.label })) },
      { key: "budget", label: "Budget lines", total: lines.length, items: lines.map((l) => ({ title: l.d, sub: `${l.code} · ${money(Number(l.rev))} revised`, href: `/budget/lines/${l.id}`, tag: "Budget" })) },
      { key: "story", label: "Stories", total: 1, items: [{ title: "The road that brought the market back", sub: "Before & after · 4 min read", href: "/design-preview/story", thumb: IMG.roadAfter, tag: "Story" }] },
      { key: "indicator", label: "Indicators", total: roadInd ? 1 : 0, items: roadInd ? [{ title: roadInd.name, sub: "Results framework · latest approved value", href: `/results/indicators/${roadInd.id}`, tag: "Indicator" }] : [] },
      { key: "report", label: "Citizen reports", total: reports.length, items: reports.map((r) => ({ title: r.title, sub: `${r.code} · ${r.status.replace("_", " ")}`, href: `/feedback/${r.id}`, tag: "Report" })) },
      { key: "document", label: "Documents", total: files.length, items: files.map((x) => ({ title: x.filename, sub: `${x.fileType.toUpperCase()} · ${x.visibility === "public" ? "Public" : "Internal"} · matched in extracted text`, href: `/sources/${x.id}`, tag: x.visibility === "public" ? "Public" : "Internal" })) },
    ],
    photos: [[IMG.roadAfter, "Paved road with side drains"], [IMG.roadDuring, "Road roller on base course"], [IMG.officer, "Officer inspecting a culvert"], [IMG.roadBefore, "Flooded laterite road"]].map(([src, caption]) => ({ src, caption, href: "/design-preview/project" })),
  };
  return (
    <>
      <PreviewBanner label="Site-wide search" />
      <StaffChrome name={s.profile.name} unit={s.profile.meUnitName} user={`${s.profile.executiveTitle}'s office`} active="overview" searchOpen searchData={data}>
        <div aria-hidden className="mx-auto max-w-[1180px] px-4 pt-6 md:px-10 md:pt-10">
          <div className="eyebrow">Executive overview</div><h1 className="display mt-2 text-[34px] md:text-[48px]">The state of delivery</h1>
          <div className="panel mt-8 h-[260px]" /><div className="mt-6 grid gap-5 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="panel h-[200px]" />)}</div><div className="panel mt-6 h-[320px]" />
        </div>
      </StaffChrome>
    </>
  );
}

