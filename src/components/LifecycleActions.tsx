import { headers } from "next/headers";
import { availableActions, type Lifecycle, type LifecycleAction } from "@/lib/lifecycle";
import { getViewer } from "@/lib/auth";
import { lifecycleAction } from "@/app/actions/lifecycle";
import type { ContentType } from "@/lib/lifecycle-server";
import { LifecycleBadge } from "./ui";

const LABEL: Record<LifecycleAction, string> = { submit: "Submit for review", return: "Return to draft", publish: "Publish", unpublish: "Unpublish", archive: "Archive", republish: "Republish", trash: "Move to trash", restore: "Restore", purge: "Delete permanently" };
const CLS: Partial<Record<LifecycleAction, string>> = { publish: "btn-primary", republish: "btn-primary", submit: "btn-primary", trash: "btn-danger", purge: "btn-danger" };

/** The one lifecycle control used for every content type. */
export default async function LifecycleActions({ type, id, item, back }: { type: ContentType; id: string; item: { lifecycle: Lifecycle; prevLifecycle?: Lifecycle | null; mdaId?: string | null; areaPath?: string | null }; back?: string }) {
  const v = await getViewer();
  const acts = v ? availableActions(v.actor, item) : [];
  const path = back ?? (await headers()).get("x-sme-path") ?? "/content";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <LifecycleBadge l={item.lifecycle} />
      {acts.map((a) => (
        <form key={a} action={lifecycleAction}>
          <input type="hidden" name="type" value={type} /><input type="hidden" name="id" value={id} /><input type="hidden" name="action" value={a} /><input type="hidden" name="back" value={path} />
          <button className={`${CLS[a] ?? "btn-soft"} btn-sm`}>{LABEL[a]}</button>
        </form>
      ))}
      {!acts.length && <span className="text-xs muted">No actions available to you.</span>}
    </div>
  );
}
