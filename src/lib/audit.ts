import { db, schema } from "@/db";

export interface AuditEntry {
  actorId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  meta?: unknown;
  costUsd?: number;
  ip?: string | null;
}

/** Append-only audit trail. Every write path in the app calls this. */
export async function audit(e: AuditEntry, tx: Pick<typeof db, "insert"> = db) {
  await tx.insert(schema.auditLog).values({
    actorId: e.actorId ?? null, action: e.action, entityType: e.entityType ?? null, entityId: e.entityId ?? null,
    before: (e.before ?? null) as object, after: (e.after ?? null) as object, meta: (e.meta ?? null) as object,
    costUsd: e.costUsd ?? null, ip: e.ip ?? null,
  });
}

/** Only the fields that changed (for compact before/after records). */
export function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>) {
  const b: Record<string, unknown> = {}, a: Record<string, unknown> = {};
  for (const k of Object.keys(after)) {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) { b[k] = before[k]; a[k] = after[k]; }
  }
  return { before: b, after: a };
}
