"use client";
import { useActionState } from "react";
import { login } from "@/app/actions/auth";

export default function LoginForm({ next }: { next: string }) {
  const [st, act, pending] = useActionState(login, null as null | { error?: string });
  return (
    <form action={act} className="space-y-3">
      <input type="hidden" name="next" value={next} />
      <div><label className="label" htmlFor="u">Username</label><input id="u" name="username" className="input" autoComplete="username" required /></div>
      <div><label className="label" htmlFor="p">Password</label><input id="p" name="password" type="password" className="input" autoComplete="current-password" required /></div>
      {st?.error && <p className="text-sm text-red-700">{st.error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
