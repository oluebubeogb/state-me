"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { transition, isContentType } from "@/lib/lifecycle-server";
import type { LifecycleAction } from "@/lib/lifecycle";

export async function lifecycleAction(fd: FormData) {
  const v = await getViewer();
  if (!v) throw new Error("Sign in first");
  const type = String(fd.get("type")), id = String(fd.get("id")), action = String(fd.get("action")) as LifecycleAction;
  if (!isContentType(type)) throw new Error("Bad type");
  const r = await transition(v.actor, type, id, action, String(fd.get("note") ?? "") || undefined);
  const back = String(fd.get("back") ?? "") || "/content";
  if (!r.ok) redirect(`${back}${back.includes("?") ? "&" : "?"}err=${encodeURIComponent(r.error ?? "Not allowed")}`);
  revalidatePath(back);
  redirect(r.deleted ? "/content?msg=Deleted" : back);
}
