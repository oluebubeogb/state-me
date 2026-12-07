import { getSettings } from "./settings";
import { getLookups } from "./lookups";
import { getViewer } from "./auth";
import { drillContext } from "./lookups";
import { money as fmtMoney, num } from "./format";
import type { MeasureDef } from "./explore";

/** Everything most pages need. */
export async function pageCtx() {
  const [s, lk, v] = await Promise.all([getSettings(), getLookups(), getViewer()]);
  const fmt = (n: number) => fmtMoney(n, s.profile.currency);
  return { s, lk, v, ctx: drillContext(lk, s), money: fmt, fmtFor: (m: MeasureDef) => (m.money ? fmt : (n: number) => num(n)) };
}
export type Sp = Promise<Record<string, string | string[] | undefined>>;
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
