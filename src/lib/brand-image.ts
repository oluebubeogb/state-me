import { safeColor, type StateProfile } from "./profile";

/** Initials badge used when no logo has been uploaded yet. */
export function fallbackLogoSvg(p: Pick<StateProfile, "shortName" | "name" | "primaryColor" | "accentColor">) {
  const initials = (p.shortName || p.name || "M&E").split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase().replace(/&/g, "&amp;").replace(/</g, "");
  const c = safeColor(p.primaryColor, "#334155"), a = safeColor(p.accentColor, "#0EA5E9");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><circle cx="128" cy="128" r="120" fill="${c}"/><circle cx="128" cy="128" r="100" fill="none" stroke="${a}" stroke-width="8"/><text x="128" y="150" font-family="Arial,Helvetica,sans-serif" font-size="72" font-weight="700" fill="#fff" text-anchor="middle">${initials}</text></svg>`;
}
