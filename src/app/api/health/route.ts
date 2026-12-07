import { pg } from "@/db";
import { getRedis, redisUrl } from "@/lib/redis";

export const dynamic = "force-dynamic";

const withTimeout = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

/**
 * Liveness/readiness for Coolify and Docker healthchecks. 200 when the database answers and, if REDIS_URL is set,
 * Redis answers too. Reveals nothing beyond up/down per dependency.
 */
export async function GET() {
  const checks: { db: "ok" | "down"; redis: "ok" | "down" | "not_configured" } = { db: "down", redis: redisUrl() ? "down" : "not_configured" };
  try { await withTimeout(pg`select 1`, 3000); checks.db = "ok"; } catch { /* down */ }
  if (redisUrl()) {
    try {
      const r = getRedis();
      if (r && r.status !== "ready") await withTimeout(new Promise((res) => r.once("ready", res)), 3000);
      if (r && (await withTimeout(r.ping(), 3000)) === "PONG") checks.redis = "ok";
    } catch { /* down */ }
  }
  const ok = checks.db === "ok" && checks.redis !== "down";
  return Response.json({ ok, ...checks }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
