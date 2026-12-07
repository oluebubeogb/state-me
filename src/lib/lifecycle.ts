/**
 * One content lifecycle for every content type:
 *   draft -> in_review -> published -> archived, and trashed (restorable) from any state, then permanent delete.
 * Pure rules here; lifecycle-server.ts applies them to tables and writes the audit trail.
 */
import { can, inScope, type Actor } from "./rbac";

export type Lifecycle = "draft" | "in_review" | "published" | "archived" | "trashed";
export const LIFECYCLES: Lifecycle[] = ["draft", "in_review", "published", "archived", "trashed"];
export type LifecycleAction = "submit" | "return" | "publish" | "unpublish" | "archive" | "republish" | "trash" | "restore" | "purge";

export const LIFECYCLE_LABEL: Record<Lifecycle, string> = { draft: "Draft", in_review: "In review", published: "Published", archived: "Archived", trashed: "Trashed" };

const MOVES: Record<Exclude<LifecycleAction, "restore" | "purge">, { from: Lifecycle[]; to: Lifecycle; needs: "content.edit" | "content.publish" }> = {
  submit: { from: ["draft"], to: "in_review", needs: "content.edit" },
  return: { from: ["in_review"], to: "draft", needs: "content.edit" },
  publish: { from: ["in_review"], to: "published", needs: "content.publish" },
  unpublish: { from: ["published"], to: "draft", needs: "content.publish" },
  archive: { from: ["published"], to: "archived", needs: "content.publish" },
  republish: { from: ["archived"], to: "published", needs: "content.publish" },
  trash: { from: ["draft", "in_review", "published", "archived"], to: "trashed", needs: "content.edit" },
};

export interface TransitionResult { ok: boolean; to?: Lifecycle; error?: string; deleted?: boolean }

/**
 * Decide a lifecycle move. `prev` is the state saved when the item was trashed (restore returns there,
 * except that restoring to published needs publish rights; otherwise it comes back as a draft).
 */
export function planTransition(actor: Actor, item: { lifecycle: Lifecycle; prevLifecycle?: Lifecycle | null; mdaId?: string | null; areaPath?: string | null }, action: LifecycleAction): TransitionResult {
  if (!inScope(actor, item)) return { ok: false, error: "Outside your MDA / area." };
  if (action === "purge") {
    if (item.lifecycle !== "trashed") return { ok: false, error: "Only trashed items can be deleted permanently." };
    if (!can(actor, "content.purge")) return { ok: false, error: "Only a super admin can delete permanently." };
    return { ok: true, deleted: true };
  }
  if (action === "restore") {
    if (item.lifecycle !== "trashed") return { ok: false, error: "Item is not in the trash." };
    if (!can(actor, "content.edit")) return { ok: false, error: "Not allowed." };
    let to: Lifecycle = item.prevLifecycle && item.prevLifecycle !== "trashed" ? item.prevLifecycle : "draft";
    if ((to === "published" || to === "archived") && !can(actor, "content.publish")) to = "draft";
    return { ok: true, to };
  }
  const m = MOVES[action];
  if (!m) return { ok: false, error: "Unknown action." };
  if (!m.from.includes(item.lifecycle)) return { ok: false, error: `Cannot ${action} an item that is ${LIFECYCLE_LABEL[item.lifecycle].toLowerCase()}.` };
  if (!can(actor, m.needs)) return { ok: false, error: m.needs === "content.publish" ? "Only the M&E directorate can publish." : "Not allowed." };
  // Anyone who could trash a published item could unpublish it; keep that a publisher decision.
  if (action === "trash" && (item.lifecycle === "published" || item.lifecycle === "archived") && !can(actor, "content.publish")) return { ok: false, error: "Only the M&E directorate can trash published items." };
  return { ok: true, to: m.to };
}

/** Actions to offer in the UI for an item. */
export function availableActions(actor: Actor, item: Parameters<typeof planTransition>[1]): LifecycleAction[] {
  const all: LifecycleAction[] = ["submit", "return", "publish", "unpublish", "archive", "republish", "trash", "restore", "purge"];
  return all.filter((a) => planTransition(actor, item, a).ok);
}

export const isPublic = (l: Lifecycle) => l === "published";
