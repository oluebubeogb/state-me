import Link from "next/link";
import { ArrowRight, Building2, Mail, MapPin, Phone, ClipboardCheck, Target, Users, FileStack, ScrollText, Info, ListChecks, Crown, Landmark, Briefcase } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { heroFor } from "@/lib/imagery";
import { fmtDate } from "@/lib/format";
import { getOffice, officePhoto, listLeaders, LEADER_GROUPS } from "@/lib/office";
import { latestByType } from "@/lib/me-reports";
import { IconChip, SectionHead } from "@/components/v2/ui";
import { Avatar, ReportCard } from "@/components/v2/office";

export const dynamic = "force-dynamic";
export const metadata = { title: "About the M&E office" };

const GROUP_ICONS = { executive: { icon: Crown, tone: "amber" }, office: { icon: Landmark, tone: "brand" }, cabinet: { icon: Briefcase, tone: "sky" } } as const;
const FN_ICONS = [ClipboardCheck, Target, Users, Building2];

export default async function Page() {
  const { s } = await pageCtx();
  const [office, leaders, latest, hero] = await Promise.all([getOffice(), listLeaders(true), latestByType(), heroFor("about")]);
  const name = office.enabled && office.name ? office.name : s.profile.meUnitName;
  const head = office.enabled ? await officePhoto(office) : null;
  return (
    <>
      <section className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10">{hero ? <img src={hero.url} alt={hero.caption} className="img-cover" /> : <div className="h-full w-full bg-[linear-gradient(135deg,var(--brand-dark),var(--brand))]" />}<div className="shade absolute inset-0" /></div>
        <div className="page-container mx-auto flex min-h-[340px] max-w-[1240px] flex-col justify-end pb-9 pt-28 md:min-h-[400px]">
          <div className="eyebrow text-white/75">{s.profile.officialName || s.profile.name}</div>
          <h1 className="mt-2 max-w-[720px] text-[18px] font-semibold leading-snug text-white">{name}</h1>
          {office.enabled && office.reportsTo && <p className="mt-2 max-w-[640px] text-[15px] text-white/85">{office.reportsTo}</p>}
        </div>
      </section>

      <div className="page-container mx-auto max-w-[1240px] py-10 md:py-14">
        <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          {office.enabled && office.headName && (
            <div className="panel p-5 md:p-7">
              <div className="flex items-center gap-4">
                <Avatar name={office.headName} photo={head} size={84} />
                <div className="min-w-0"><div className="text-[17px] font-semibold">{office.headName}</div><div className="text-[14px] muted2">{office.headTitle}</div></div>
              </div>
              {office.mandate && <><div className="mt-6 flex items-center gap-3"><IconChip icon={ScrollText} tone="amber" size={34} /><h2 className="text-[17px] font-semibold">Mandate</h2></div><div className="mt-2 space-y-3 text-[15px] leading-[1.5] ink2">{office.mandate.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</div></>}
            </div>
          )}
          <div className="space-y-6">
            {office.about && <div className="panel p-5 md:p-7"><div className="flex items-center gap-3"><IconChip icon={Info} tone="brand" size={34} /><h2 className="text-[17px] font-semibold">About the office</h2></div><div className="mt-2 space-y-3 text-[15px] leading-[1.5] ink2">{office.about.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</div></div>}
            {office.functions.length > 0 && (
              <div className="panel p-5 md:p-7"><div className="flex items-center gap-3"><IconChip icon={ListChecks} tone="green" size={34} /><h2 className="text-[17px] font-semibold">What the office does</h2></div>
                <ul className="mt-3 space-y-3">{office.functions.map((f, i) => { const I = FN_ICONS[i % FN_ICONS.length]; return <li key={i} className="flex items-start gap-3 text-[15px] leading-[1.45]"><IconChip icon={I} tone={(["brand", "accent", "sky", "green"] as const)[i % 4]} size={34} /><span className="pt-1.5">{f}</span></li>; })}</ul>
              </div>
            )}
          </div>
        </div>

        {latest.length > 0 && (
          <section className="mt-12">
            <SectionHead icon={FileStack} tone="brand" title="Latest M&E reports" action={<Link href="/me-reports" className="inline-flex items-center gap-1 text-[14px] font-medium text-[var(--brand)]">All reports<ArrowRight size={15} /></Link>} />
            <div className="grid gap-4 md:grid-cols-3">{latest.map((r) => <ReportCard key={r.id} r={r} meta={r.publishedAt ? `Published ${fmtDate(r.publishedAt, s.profile.timezone)}` : null} />)}</div>
          </section>
        )}

        {leaders.length > 0 && (
          <section id="leadership" className="mt-12">
            <SectionHead icon={Users} tone="violet" title="Leadership" />
            {LEADER_GROUPS.map((g) => { const ls = leaders.filter((l) => l.grouping === g.key); return ls.length ? (
              <div key={g.key} className="mt-5"><div className="mb-3 flex items-center gap-2.5"><IconChip icon={GROUP_ICONS[g.key].icon} tone={GROUP_ICONS[g.key].tone} size={30} /><h3 className="text-[15px] font-semibold">{g.label}</h3></div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{ls.map((l) => <div key={l.id} className="panel flex items-start gap-4 p-4"><Avatar name={l.name} photo={l.photo} size={56} /><div className="min-w-0"><div className="text-[15px] font-semibold leading-snug">{l.name}</div><div className="text-[13px] leading-snug muted2">{l.title}</div>{l.bio && <p className="mt-2 text-[13.5px] leading-[1.45] ink2">{l.bio}</p>}</div></div>)}</div>
              </div>) : null; })}
          </section>
        )}

        {office.enabled && (office.email || office.phone || office.address) && (
          <section className="panel mt-12 grid gap-4 p-5 md:grid-cols-3 md:p-7">
            {office.address && <div className="flex items-start gap-3 text-[14px]"><IconChip icon={MapPin} tone="green" size={36} /><div><div className="muted2 text-[13px]">Address</div>{office.address}</div></div>}
            {office.email && <div className="flex items-start gap-3 text-[14px]"><IconChip icon={Mail} tone="sky" size={36} /><div><div className="muted2 text-[13px]">Email</div><a href={`mailto:${office.email}`}>{office.email}</a></div></div>}
            {office.phone && <div className="flex items-start gap-3 text-[14px]"><IconChip icon={Phone} tone="accent" size={36} /><div><div className="muted2 text-[13px]">Phone</div>{office.phone}</div></div>}
          </section>
        )}
      </div>
    </>
  );
}
