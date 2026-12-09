import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { mustCan } from "@/lib/auth";
import { ROLES, roleLabel } from "@/lib/rbac";
import { fmtDateTime } from "@/lib/format";
import { Card, PageHeader, Notice } from "@/components/ui";
import { saveUser } from "@/app/actions/admin";
import { UserPlus, Users } from "lucide-react";

export const metadata = { title: "Users" };
export default async function Page({ searchParams }: { searchParams: Sp }) {
  const v = await mustCan("users.manage");
  const sp = await searchParams;
  const { s, lk } = await pageCtx();
  const users = await db.select().from(schema.users).orderBy(asc(schema.users.username));
  const top = s.areaLevels[0]?.label ?? "Area";
  const areaOpts = lk.areas.filter((a) => a.level <= 1).sort((a, b) => a.path.localeCompare(b.path));
  const sel = (u?: (typeof users)[number]) => (
    <>
      <select name="role" defaultValue={u?.role ?? "viewer"} className="input py-1">{ROLES.map((r) => <option key={r} value={r}>{roleLabel(r, top)}</option>)}</select>
      <select name="mdaId" defaultValue={u?.mdaId ?? ""} className="input py-1"><option value="">No MDA</option>{lk.mdas.map((m) => <option key={m.id} value={m.id}>{m.shortName ?? m.name}</option>)}</select>
      <select name="areaId" defaultValue={u?.areaId ?? ""} className="input py-1"><option value="">Statewide</option>{areaOpts.map((a) => <option key={a.id} value={a.id}>{a.level ? "  · " : ""}{a.name}</option>)}</select>
    </>
  );
  return (
    <div>
      <PageHeader icon={Users} title="Users and roles" subtitle={`Roles: super admin, M&E directorate, MDA officer (scoped to one MDA), field officer, ${top} officer (scoped to an area), viewer.`} />
      {sp.msg && <div className="mb-3"><Notice tone="ok">{one(sp.msg)}</Notice></div>}
      <Card className="overflow-x-auto">
        <table className="tbl"><thead><tr><th>User</th><th>Name / email</th><th>Role · MDA · area</th><th>New password</th><th>Active</th><th>Last login</th><th /></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}><td className="font-mono text-xs">{u.username}</td><td colSpan={6}>
                <form action={saveUser} className="grid grid-cols-[1.5fr_1.5fr_1fr_1fr_1fr_1fr_auto_auto_auto] items-center gap-2 text-sm">
                  <input type="hidden" name="id" value={u.id} />
                  <input name="displayName" defaultValue={u.displayName} className="input py-1" /><input name="email" defaultValue={u.email ?? ""} className="input py-1" />{sel(u)}
                  <input name="password" type="password" placeholder="unchanged" autoComplete="new-password" className="input py-1" />
                  <input type="checkbox" name="active" defaultChecked={u.active} disabled={u.id === v.user.id} />{u.id === v.user.id && <input type="hidden" name="active" value="on" />}
                  <span className="text-xs muted">{fmtDateTime(u.lastLoginAt, s.profile.timezone)}</span>
                  <button className="btn-soft btn-sm">Save</button>
                </form>
              </td></tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card icon={UserPlus} tone="green" className="mt-4" title="Add user">
        <form action={saveUser} className="grid gap-2 text-sm md:grid-cols-4">
          <input name="username" placeholder="username" required className="input py-1" /><input name="displayName" placeholder="Full name" className="input py-1" /><input name="email" placeholder="Email" className="input py-1" /><input name="password" type="password" placeholder="Password (10+ characters)" autoComplete="new-password" required className="input py-1" />
          {sel()}<button className="btn-primary btn-sm">Create user</button>
        </form>
      </Card>
    </div>
  );
}
