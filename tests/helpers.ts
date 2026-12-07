import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Actor } from "@/lib/rbac";

/** Actor for a seeded demo user. */
export async function actorOf(username: string): Promise<Actor> {
  const [u] = await db.select({ u: schema.users, path: schema.areas.path }).from(schema.users).leftJoin(schema.areas, eq(schema.areas.id, schema.users.areaId)).where(eq(schema.users.username, username));
  if (!u) throw new Error(`no user ${username}`);
  return { id: u.u.id, role: u.u.role, mdaId: u.u.mdaId, areaId: u.u.areaId, areaPath: u.path };
}

import { setAiTransport, setAiConfiguredForTests } from "@/lib/ai/replicate";

/** Fake Replicate: every prediction succeeds immediately with the responder's text. Returns the call log. */
export function mockAi(responder: (prompt: string, url: string) => string) {
  const calls: { url: string; prompt: string }[] = [];
  setAiConfiguredForTests(true);
  setAiTransport(async (url, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const prompt = String(body.input?.prompt ?? "");
    calls.push({ url: String(url), prompt });
    return new Response(JSON.stringify({ id: `p${calls.length}`, status: "succeeded", output: [responder(prompt, String(url))], metrics: { predict_time: 2 } }), { status: 201, headers: { "Content-Type": "application/json" } });
  });
  return calls;
}
export function unmockAi() { setAiTransport(null); setAiConfiguredForTests(false); }
