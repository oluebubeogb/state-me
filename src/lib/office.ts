/**
 * The M&E office profile (name, head, mandate, contacts) and the public leadership list.
 * Both are admin-managed and stored in the database; nothing state-specific lives in code.
 */
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { photoUrl } from "./media-access";

export interface OfficeProfile {
  enabled: boolean;
  name: string;
  headName: string;
  headTitle: string;
  headPhotoMediaId: string;
  reportsTo: string;
  mandate: string;
  about: string;
  functions: string[];
  email: string;
  phone: string;
  address: string;
}
export const BLANK_OFFICE: OfficeProfile = { enabled: false, name: "", headName: "", headTitle: "", headPhotoMediaId: "", reportsTo: "", mandate: "", about: "", functions: [], email: "", phone: "", address: "" };
export const LEADER_GROUPS = [{ key: "executive", label: "Executive" }, { key: "office", label: "M&E office" }, { key: "cabinet", label: "Commissioners and heads of agencies" }] as const;
export type LeaderGroup = (typeof LEADER_GROUPS)[number]["key"];

/** Merge a stored value over the blank profile, keeping only known fields of the right type. */
export function normaliseOffice(v: unknown): OfficeProfile {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out = { ...BLANK_OFFICE };
  for (const k of Object.keys(BLANK_OFFICE) as (keyof OfficeProfile)[]) {
    const x = o[k];
    if (k === "functions") out.functions = Array.isArray(x) ? x.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 20) : [];
    else if (k === "enabled") out.enabled = x === true;
    else if (typeof x === "string") (out as Record<string, unknown>)[k] = x.trim().slice(0, k === "about" || k === "mandate" ? 4000 : 300);
  }
  return out;
}

export async function getOffice(): Promise<OfficeProfile> {
  try { const [r] = await db.select().from(schema.settings).where(eq(schema.settings.key, "office")); return normaliseOffice(r?.value); } catch { return { ...BLANK_OFFICE }; }
}

export async function saveOffice(v: Partial<OfficeProfile>) {
  const value = normaliseOffice({ ...(await getOffice()), ...v });
  await db.insert(schema.settings).values({ key: "office", value }).onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  return value;
}

export type Leader = typeof schema.leaders.$inferSelect & { photo: string | null };

/** Leaders in display order. Public callers get only visible ones. */
export async function listLeaders(publicOnly = true): Promise<Leader[]> {
  const rows = await db.select().from(schema.leaders).orderBy(asc(schema.leaders.sortOrder), asc(schema.leaders.createdAt));
  const ids = rows.map((r) => r.photoMediaId).filter((x): x is string => !!x);
  const media = ids.length ? await db.select().from(schema.media).where(eq(schema.media.ownerType, "leader")) : [];
  const by = new Map(media.map((m) => [m.id, m]));
  return rows.filter((r) => !publicOnly || r.visible).map((r) => { const m = r.photoMediaId ? by.get(r.photoMediaId) : null; return { ...r, photo: m ? photoUrl(m, "public") : null }; });
}

export async function officePhoto(o: OfficeProfile) {
  if (!o.headPhotoMediaId) return null;
  const [m] = await db.select().from(schema.media).where(eq(schema.media.id, o.headPhotoMediaId));
  return m ? photoUrl(m, "public") : null;
}

/** Initials for an avatar placeholder ("Dr. Jane A. Doe" -> "JD"). */
export function initials(name: string) {
  const parts = name.replace(/\b(Dr|Mr|Mrs|Ms|Prof|Engr|Chief|Mazi|Sir|Hon|Barr|Arc|Pharm|Rt|Rev)\.?\s+/gi, "").split(/\s+/).filter((p) => /^[A-Za-z]/.test(p) && p.length > 1 && !/^(OFR|CON|GCON|MFR|OON)$/.test(p));
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "•";
}
