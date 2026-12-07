import { getRedis } from "./redis";

const mem = new Map<string, { n: number; reset: number }>();

/** Fixed-window limiter; Redis when available, memory otherwise. */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
  const r = getRedis();
  if (r && r.status === "ready") {
    try {
      const k = `rl:${key}`;
      const n = await r.incr(k);
      if (n === 1) await r.expire(k, windowSec);
      return n <= limit;
    } catch { /* fall through */ }
  }
  const now = Date.now();
  const e = mem.get(key);
  if (!e || e.reset < now) { mem.set(key, { n: 1, reset: now + windowSec * 1000 }); return true; }
  e.n++;
  return e.n <= limit;
}
