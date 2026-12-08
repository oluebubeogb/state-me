/** Role-based access with MDA / area scoping. Pure: no DB, so it is unit-tested directly. */
export type Role = "super_admin" | "me_directorate" | "mda_officer" | "field_officer" | "lga_officer" | "viewer";
export const ROLES: Role[] = ["super_admin", "me_directorate", "mda_officer", "field_officer", "lga_officer", "viewer"];

export interface Actor {
  id: string;
  role: Role;
  mdaId: string | null;
  areaId: string | null;
  /** Materialised path of the actor's area ("/<lga>/<ward>/"), or null. */
  areaPath: string | null;
}

/** Labels use the configured top admin level (e.g. "LGA officer") so nothing state-specific is baked in. */
export function roleLabel(r: Role, topLevelLabel = "Area") {
  return ({
    super_admin: "Super admin", me_directorate: "M&E directorate", mda_officer: "MDA officer",
    field_officer: "Field officer", lga_officer: `${topLevelLabel} officer`, viewer: "Viewer",
  } as const)[r];
}

export type Permission =
  | "settings.manage" | "users.manage" | "audit.view" | "data.read"
  | "budget.edit" | "project.edit" | "visit.create" | "visit.verify"
  | "actual.submit" | "actual.verify" | "actual.approve"
  | "content.edit" | "content.publish" | "content.purge"
  | "feedback.triage" | "feedback.respond" | "ingest.upload" | "ingest.review" | "ai.use" | "evaluation.edit" | "office.manage";

const MATRIX: Record<Permission, Role[]> = {
  "settings.manage": ["super_admin"],
  "users.manage": ["super_admin"],
  "audit.view": ["super_admin", "me_directorate"],
  "data.read": ["super_admin", "me_directorate", "mda_officer", "field_officer", "lga_officer", "viewer"],
  "budget.edit": ["super_admin", "me_directorate", "mda_officer"],
  "project.edit": ["super_admin", "me_directorate", "mda_officer"],
  "visit.create": ["super_admin", "me_directorate", "mda_officer", "field_officer", "lga_officer"],
  "visit.verify": ["super_admin", "me_directorate", "mda_officer"],
  "actual.submit": ["super_admin", "me_directorate", "mda_officer", "lga_officer"],
  "actual.verify": ["super_admin", "me_directorate"],
  "actual.approve": ["super_admin", "me_directorate"],
  "content.edit": ["super_admin", "me_directorate", "mda_officer"],
  "content.publish": ["super_admin", "me_directorate"],
  "content.purge": ["super_admin"],
  "feedback.triage": ["super_admin", "me_directorate"],
  "feedback.respond": ["super_admin", "me_directorate", "mda_officer", "lga_officer"],
  "ingest.upload": ["super_admin", "me_directorate", "mda_officer"],
  "ingest.review": ["super_admin", "me_directorate", "mda_officer"],
  "ai.use": ["super_admin", "me_directorate", "mda_officer", "field_officer", "lga_officer"],
  "evaluation.edit": ["super_admin", "me_directorate"],
  /** M&E office profile, leadership list and featured headlines on the public site. */
  "office.manage": ["super_admin", "me_directorate"],
};

export const can = (a: Actor | null | undefined, p: Permission) => !!a && MATRIX[p].includes(a.role);

/** Roles that see every MDA and area. */
export const isStatewide = (a: Actor) => a.role === "super_admin" || a.role === "me_directorate" || a.role === "viewer";

export interface Scope { mdaId?: string; areaPath?: string }

/** The data slice an actor may read. Empty object = everything. */
export function scopeOf(a: Actor): Scope {
  if (isStatewide(a)) return {};
  const s: Scope = {};
  if (a.mdaId && (a.role === "mda_officer" || a.role === "field_officer")) s.mdaId = a.mdaId;
  if (a.areaPath && (a.role === "lga_officer" || a.role === "field_officer")) s.areaPath = a.areaPath;
  if (!s.mdaId && !s.areaPath) s.mdaId = "00000000-0000-0000-0000-000000000000"; // scoped role with no assignment sees nothing
  return s;
}

/** Is a record (its MDA and the path of its area) inside the actor's scope? */
export function inScope(a: Actor, rec: { mdaId?: string | null; areaPath?: string | null }) {
  const s = scopeOf(a);
  if (s.mdaId && rec.mdaId !== s.mdaId) return false;
  if (s.areaPath && !(rec.areaPath ?? "").startsWith(s.areaPath)) return false;
  return true;
}

/** Permission AND scope. */
export const canOn = (a: Actor | null | undefined, p: Permission, rec: { mdaId?: string | null; areaPath?: string | null }) => !!a && can(a, p) && inScope(a, rec);

/** Four-eyes rule: nobody verifies or approves their own submission. */
export function canReview(a: Actor, step: "verify" | "approve", rec: { submittedBy?: string | null; verifiedBy?: string | null; mdaId?: string | null; areaPath?: string | null }) {
  if (!can(a, step === "verify" ? "actual.verify" : "actual.approve")) return false;
  if (!inScope(a, rec)) return false;
  if (rec.submittedBy && rec.submittedBy === a.id) return false;
  if (step === "approve" && rec.verifiedBy && rec.verifiedBy === a.id && a.role !== "super_admin") return false;
  return true;
}
