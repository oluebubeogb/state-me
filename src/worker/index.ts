/** Background worker: photo processing, AI checks, document extraction, anomaly scans, email. `npm run worker`. */
import { Worker, Queue } from "bullmq";
import IORedis from "ioredis";
import { QUEUE_NAME } from "@/lib/queue";
import { runJob } from "./jobs";

const url = process.env.REDIS_URL;
if (!url) { console.error("REDIS_URL is required for the worker"); process.exit(1); }
const connection = new IORedis(url, { maxRetriesPerRequest: null });

const worker = new Worker(QUEUE_NAME, async (job) => runJob(job.name, job.data), { connection, concurrency: Number(process.env.WORKER_CONCURRENCY ?? 2) });
worker.on("completed", (j) => console.log(`[worker] done ${j.name} ${j.id}`));
worker.on("failed", (j, e) => console.error(`[worker] failed ${j?.name} ${j?.id}: ${e.message}`));

const q = new Queue(QUEUE_NAME, { connection });
await q.upsertJobScheduler("anomalies-nightly", { pattern: process.env.ANOMALY_CRON || "15 2 * * *" }, { name: "anomalies.scan", data: {} });
console.log(`[worker] ready on queue ${QUEUE_NAME}`);
// Self-heal: if the search index is empty (e.g. the bootstrap reindex failed or never ran), rebuild it now.
try {
  const { db } = await import("@/db");
  const { sql } = await import("drizzle-orm");
  const rows = (await db.execute(sql`select count(*)::int as n from search_docs`)) as unknown as { n: number }[];
  if (!rows[0]?.n) {
    await q.add("search.reindex", {}, { jobId: "reindex-empty-index" });
    console.log("[worker] search index is empty: queued a rebuild");
  }
} catch (e) { console.error("[worker] search index check failed", (e as Error).message); }

const stop = async () => { await worker.close(); await connection.quit(); process.exit(0); };
process.on("SIGTERM", stop); process.on("SIGINT", stop);
