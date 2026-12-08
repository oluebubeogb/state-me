import { getSettings } from "@/lib/settings";
import { appName } from "@/lib/profile";
import LoginForm from "./LoginForm";

export const metadata = { title: "Sign in" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const s = await getSettings();
  const { next } = await searchParams;
  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-mist p-4">
      <div className="card w-full max-w-sm p-6">
        <div className="mb-4 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo" alt="" className="h-16 w-auto max-w-[96px] object-contain" />
          <div><div className="font-bold">{appName(s.profile)}</div><div className="text-xs muted">{s.profile.officialName}</div></div>
        </div>
        <LoginForm next={next ?? ""} />
        <p className="mt-4 text-xs muted">Citizens do not need an account: <a href="/report">report an issue</a> or <a href="/open-data">see the open data</a>.</p>
      </div>
    </div>
  );
}
