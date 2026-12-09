import Link from "next/link";
import { ArrowDown, ArrowUp, Eye, EyeOff, Landmark, Trash2, Users, UserPlus } from "lucide-react";
import { one, type Sp } from "@/lib/page";
import { requireViewer } from "@/lib/auth";
import { getOffice, officePhoto, listLeaders, LEADER_GROUPS } from "@/lib/office";
import { saveOfficeAction, saveLeaderAction, leaderOpAction } from "@/app/actions/office";
import { Card, PageHeader, Notice, Empty } from "@/components/ui";
import { Avatar } from "@/components/v2/office";

export const metadata = { title: "M&E office & leadership" };

function LeaderFields({ l }: { l?: Awaited<ReturnType<typeof listLeaders>>[number] }) {
  return (
    <>
      {l && <input type="hidden" name="id" value={l.id} />}
      <div className="grid gap-2 sm:grid-cols-2">
        <div><label className="label">Name</label><input name="name" defaultValue={l?.name} required className="input" /></div>
        <div><label className="label">Title / role</label><input name="title" defaultValue={l?.title} required className="input" /></div>
        <div><label className="label">Group</label><select name="grouping" defaultValue={l?.grouping ?? "executive"} className="input">{LEADER_GROUPS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}</select></div>
        <div><label className="label">Display order</label><input name="sortOrder" type="number" defaultValue={l?.sortOrder ?? 100} className="input" /></div>
      </div>
      <div><label className="label">Short bio (factual, optional)</label><textarea name="bio" defaultValue={l?.bio ?? ""} rows={2} className="input" /></div>
      <div className="flex flex-wrap items-center gap-4">
        <div><label className="label">Photo (optional; initials are shown otherwise)</label><input type="file" name="photo" accept="image/jpeg,image/png,image/webp" className="input" /></div>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="asIs" />Use the photo exactly as uploaded</label>
        {l?.photoMediaId && <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="removePhoto" />Remove photo</label>}
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="visible" defaultChecked={l?.visible ?? true} />Show on the public site</label>
      </div>
    </>
  );
}

export default async function Page({ searchParams }: { searchParams: Sp }) {
  const sp = await searchParams;
  await requireViewer("office.manage");
  const [o, leaders] = await Promise.all([getOffice(), listLeaders(false)]);
  const photo = await officePhoto(o);
  return (
    <div>
      <PageHeader icon={Landmark} title="M&E office & leadership" subtitle="The office profile and leadership list shown on the public About page, the home page and every published report." actions={<Link href="/about" className="btn-soft btn-sm">View public page</Link>} />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      {sp.msg && <div className="mb-3"><Notice tone="ok">{one(sp.msg)}</Notice></div>}
      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Card title="Office profile" icon={Landmark}>
          <form action={saveOfficeAction} className="space-y-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={o.enabled} />Show the office on the public site</label>
            <div><label className="label">Office name</label><input name="name" defaultValue={o.name} className="input" placeholder="e.g. Office of the Special Adviser on Monitoring and Evaluation" /></div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div><label className="label">Head of office</label><input name="headName" defaultValue={o.headName} className="input" /></div>
              <div><label className="label">Head&apos;s title</label><input name="headTitle" defaultValue={o.headTitle} className="input" /></div>
            </div>
            <div className="flex items-center gap-4">
              <Avatar name={o.headName || "?"} photo={photo} size={64} />
              <div className="flex-1"><label className="label">Head&apos;s photo</label><input type="file" name="photo" accept="image/jpeg,image/png,image/webp" className="input" />
                <div className="mt-1 flex flex-wrap gap-4 text-xs"><label className="flex items-center gap-2"><input type="checkbox" name="asIs" defaultChecked />Use exactly as uploaded (no resizing)</label>{o.headPhotoMediaId && <label className="flex items-center gap-2"><input type="checkbox" name="removePhoto" />Remove photo</label>}</div></div>
            </div>
            <div><label className="label">Reports to (one line)</label><input name="reportsTo" defaultValue={o.reportsTo} className="input" /></div>
            <div><label className="label">Mandate (neutral, factual)</label><textarea name="mandate" defaultValue={o.mandate} rows={4} className="input" /></div>
            <div><label className="label">About the office</label><textarea name="about" defaultValue={o.about} rows={4} className="input" /></div>
            <div><label className="label">Functions (one per line)</label><textarea name="functions" defaultValue={o.functions.join("\n")} rows={4} className="input" /></div>
            <div className="grid gap-2 sm:grid-cols-3">
              <div><label className="label">Email</label><input name="email" defaultValue={o.email} className="input" /></div>
              <div><label className="label">Phone</label><input name="phone" defaultValue={o.phone} className="input" /></div>
              <div><label className="label">Address</label><input name="address" defaultValue={o.address} className="input" /></div>
            </div>
            <button className="btn-primary btn-sm">Save office profile</button>
          </form>
        </Card>
        <div id="leaders" className="space-y-4">
          <Card title="Leadership list" icon={Users} sub="Shown on the About page and as a strip on the home page. Hidden people stay here but not on the public site.">
            {!leaders.length ? <Empty icon={Users}>No one listed yet.</Empty> : (
              <ul className="divide-y divide-[var(--line)]">{leaders.map((l, i) => (
                <li key={l.id} className="py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={l.name} photo={l.photo} size={44} />
                    <div className="min-w-0 flex-1"><div className={`font-medium ${l.visible ? "" : "opacity-50"}`}>{l.name}</div><div className="text-xs muted">{l.title} · {LEADER_GROUPS.find((g) => g.key === l.grouping)?.label}</div></div>
                    {(["up", "down", "toggle", "delete"] as const).map((op) => (op === "up" && i === 0) || (op === "down" && i === leaders.length - 1) ? null : (
                      <form key={op} action={leaderOpAction}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="op" value={op} /><button className="ic tone-slate h-8 w-8" title={op === "toggle" ? (l.visible ? "Hide" : "Show") : op} aria-label={op}>{op === "up" ? <ArrowUp size={14} /> : op === "down" ? <ArrowDown size={14} /> : op === "toggle" ? (l.visible ? <Eye size={14} /> : <EyeOff size={14} />) : <Trash2 size={14} />}</button></form>
                    ))}
                  </div>
                  <details className="mt-2 text-sm"><summary className="cursor-pointer text-xs font-medium text-[var(--brand)]">Edit</summary><form action={saveLeaderAction} className="mt-2 space-y-2"><LeaderFields l={l} /><button className="btn-primary btn-sm">Save</button></form></details>
                </li>
              ))}</ul>
            )}
          </Card>
          <Card icon={UserPlus} tone="green" title="Add a person"><form action={saveLeaderAction} className="space-y-2 text-sm"><LeaderFields /><button className="btn-primary btn-sm">Add</button></form></Card>
        </div>
      </div>
    </div>
  );
}
