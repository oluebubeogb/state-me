import { Queue } from "bullmq";
import { getRedis } from "./redis";

export const QUEUE_NAME = process.env.QUEUE_NAME || "state-me";
export type JobName =
  | "media.process" | "visit.check" | "report.triage" | "ingest.extract" | "anomalies.scan"
  | "narrative.draft" | "email.send" | "search.index" | "search.reindex" | "story.draft" | "media.caption";

const g = globalThis as unknown as { __smeQueue?: Queue | null };

function queue(): Queue | null {
  const conn = getRedis();
  if (!conn) return null;
  if (g.__smeQueue === undefined) g.__smeQueue = new Queue(QUEUE_NAME, { connection: conn, defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 5000 }, removeOnComplete: 500, removeOnFail: 1000 } });
  return g.__smeQueue;
}

/** Enqueue for the worker; when Redis is unavailable (or INLINE_JOBS=1) run in-process so nothing is lost. */
export async function enqueue(name: JobName, data: Record<string, unknown>, opts: { delay?: number; jobId?: string; inline?: "await" } = {}) {
  const q = process.env.INLINE_JOBS === "1" ? null : queue();
  const conn = getRedis();
  if (q && conn && conn.status === "ready") {
    try { await q.add(name, data, opts); return "queued" as const; } catch { /* fall back */ }
  }
  const { runJob } = await import("@/worker/jobs");
  if (process.env.INLINE_JOBS === "1" || opts.inline === "await") { await runJob(name, data); return "inline" as const; }
  void runJob(name, data).catch((e) => console.error(`[inline job ${name}]`, e));
  return "inline" as const;
}
