/**
 * Replicate client (pattern from the reference apps) with a monthly budget cap and a cache.
 * Without REPLICATE_API_TOKEN every caller gets { ok:false } and falls back to rules/manual steps.
 * Model names live in Admin -> AI settings, never in code. Every call is logged with cost in the audit trail.
 */
import { createHash } from "crypto";
import { and, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadSettings } from "../settings";
import { audit } from "../audit";

const API = "https://api.replicate.com/v1";
export type ModelSlot = "text" | "fast" | "vision" | "embed";

type Transport = (url: string, init: RequestInit) => Promise<Response>;
let transport: Transport = (u, i) => fetch(u, i);
/** Tests swap the network for a fake Replicate. */
export function setAiTransport(t: Transport | null) { transport = t ?? ((u, i) => fetch(u, i)); }
let forceConfigured: boolean | null = null;
export function setAiConfiguredForTests(v: boolean | null) { forceConfigured = v; }

export const aiConfigured = () => (forceConfigured ?? !!process.env.REPLICATE_API_TOKEN);

function monthStart(d = new Date()) { return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); }
export async function monthSpend() {
  const [r] = await db.select({ s: sql<string>`coalesce(sum(${schema.aiJobs.costUsd}),0)` }).from(schema.aiJobs).where(gte(schema.aiJobs.createdAt, monthStart()));
  return Number(r?.s ?? 0);
}

export async function aiStatus() {
  const s = await loadSettings();
  const spend = await monthSpend();
  return { configured: aiConfigured(), enabled: s.ai.enabled, spend, budget: s.ai.monthlyBudgetUsd, models: s.ai.models, available: aiConfigured() && s.ai.enabled && spend < s.ai.monthlyBudgetUsd };
}

const headers = () => ({ Authorization: `Bearer ${process.env.REPLICATE_API_TOKEN ?? "test"}`, "Content-Type": "application/json", Prefer: "wait=60" });

async function createPrediction(model: string, input: Record<string, unknown>) {
  const [ref, version] = model.split(":");
  if (version) return transport(`${API}/predictions`, { method: "POST", headers: headers(), body: JSON.stringify({ version, input }) });
  const r = await transport(`${API}/models/${ref}/predictions`, { method: "POST", headers: headers(), body: JSON.stringify({ input }) });
  if (r.status !== 404 && r.status !== 422) return r;
  const m = await transport(`${API}/models/${ref}`, { method: "GET", headers: headers() });
  if (!m.ok) return r;
  const v = (await m.json())?.latest_version?.id;
  if (!v) return r;
  return transport(`${API}/predictions`, { method: "POST", headers: headers(), body: JSON.stringify({ version: v, input }) });
}

type Prediction = { id: string; status: string; output: unknown; error?: string; metrics?: { predict_time?: number }; urls?: { get: string } };
export interface RunResult { ok: boolean; output?: unknown; text?: string; error?: string; jobId?: string; cached?: boolean; model?: string }

export async function runModel(kind: string, slot: ModelSlot, input: Record<string, unknown>, ref: { entityType?: string; entityId?: string; requestedBy?: string | null } = {}): Promise<RunResult> {
  const s = await loadSettings();
  const model = s.ai.models[slot];
  if (!model) return { ok: false, error: `No ${slot} model set in Admin → AI.` };
  if (!aiConfigured()) return { ok: false, error: "AI not configured (no REPLICATE_API_TOKEN)." };
  if (!s.ai.enabled) return { ok: false, error: "AI is switched off in Admin → AI." };
  const inputHash = createHash("sha256").update(model + JSON.stringify(input)).digest("hex");
  const [hit] = await db.select().from(schema.aiJobs).where(and(eq(schema.aiJobs.kind, kind), eq(schema.aiJobs.inputHash, inputHash), eq(schema.aiJobs.status, "done"))).limit(1);
  if (hit) return { ok: true, output: hit.output, text: outputText(hit.output), jobId: hit.id, cached: true, model };
  if ((await monthSpend()) >= s.ai.monthlyBudgetUsd) return { ok: false, error: "AI paused: monthly budget reached." };
  const [job] = await db.insert(schema.aiJobs).values({ kind, model, input, inputHash, status: "running", entityType: ref.entityType, entityId: ref.entityId, requestedBy: ref.requestedBy ?? null }).returning();
  let cost = 0;
  try {
    const r = await createPrediction(model, input);
    if (!r.ok) throw new Error(`Replicate ${r.status}: ${(await r.text()).slice(0, 200)}`);
    let p = (await r.json()) as Prediction;
    const started = Date.now();
    while (!["succeeded", "failed", "canceled"].includes(p.status)) {
      if (Date.now() - started > 4 * 60_000) throw new Error("Timed out waiting for Replicate");
      await new Promise((res) => setTimeout(res, 1500));
      p = (await (await transport(p.urls!.get, { method: "GET", headers: headers() })).json()) as Prediction;
    }
    cost = (p.metrics?.predict_time ?? 0) * s.ai.costPerSecondUsd;
    if (p.status !== "succeeded") throw new Error(p.error ?? p.status);
    await db.update(schema.aiJobs).set({ status: "done", output: p.output as object, costUsd: Number(cost.toFixed(5)) }).where(eq(schema.aiJobs.id, job.id));
    await audit({ actorId: ref.requestedBy ?? null, action: `ai.${kind}`, entityType: ref.entityType, entityId: ref.entityId, costUsd: Number(cost.toFixed(5)), meta: { model, jobId: job.id, predictSeconds: p.metrics?.predict_time ?? 0 } });
    return { ok: true, output: p.output, text: outputText(p.output), jobId: job.id, model };
  } catch (e) {
    const msg = (e as Error).message;
    await db.update(schema.aiJobs).set({ status: "failed", error: msg, costUsd: Number(cost.toFixed(5)) }).where(eq(schema.aiJobs.id, job.id));
    await audit({ actorId: ref.requestedBy ?? null, action: `ai.${kind}.failed`, entityType: ref.entityType, entityId: ref.entityId, costUsd: Number(cost.toFixed(5)), meta: { model, error: msg.slice(0, 200) } });
    return { ok: false, error: msg, jobId: job.id, model };
  }
}

export function outputText(o: unknown): string {
  if (typeof o === "string") return o;
  if (Array.isArray(o)) return o.map((x) => (typeof x === "string" ? x : "")).join("");
  if (o && typeof o === "object" && "text" in o) return String((o as { text: unknown }).text);
  return "";
}

/** First JSON object in a model reply, or null. */
export function parseJson<T = Record<string, unknown>>(text: string): T | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as T; } catch { return null; }
}

/** Text-model input in the format Replicate's chat models accept. */
export const chatInput = (prompt: string, maxTokens = 600) => ({ prompt, max_tokens: maxTokens, max_new_tokens: maxTokens, temperature: 0.2 });
