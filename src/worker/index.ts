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

const stop = async () => { await worker.close(); await connection.quit(); process.exit(0); };
process.on("SIGTERM", stop); process.on("SIGINT", stop);
