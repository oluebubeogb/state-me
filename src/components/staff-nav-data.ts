import type { LucideIcon } from "lucide-react";
import { Activity, BookOpen, Building2, Camera, ClipboardCheck, Cog, FileStack, FileText, FlaskConical, Globe, Landmark, LayoutGrid, Library, Map, MessageSquareText, Route, ScrollText, Sparkles, Target, TriangleAlert, Users, Wallet } from "lucide-react";
import type { Permission } from "@/lib/rbac";

export type StaffItem = { href: string; label: string; perm?: Permission; group: string; icon: LucideIcon };
export const STAFF_NAV: StaffItem[] = [
  { href: "/dashboard", label: "Executive dashboard", group: "Overview", icon: LayoutGrid },
  { href: "/ask", label: "Ask the data", group: "Overview", perm: "data.read", icon: Sparkles },
  { href: "/anomalies", label: "Anomaly flags", group: "Overview", icon: TriangleAlert },
  { href: "/budget", label: "Budget performance", group: "Budget & projects", icon: Wallet },
  { href: "/projects", label: "Project register", group: "Budget & projects", icon: Route },
  { href: "/projects/map", label: "Project map", group: "Budget & projects", icon: Map },
  { href: "/field", label: "Site visit (offline)", group: "Budget & projects", perm: "visit.create", icon: Camera },
  { href: "/results", label: "Results framework", group: "Results", icon: Target },
  { href: "/results/scorecard", label: "MDA scorecards", group: "Results", icon: Building2 },
  { href: "/results/approvals", label: "Data approvals", group: "Results", icon: ClipboardCheck },
  { href: "/evaluations", label: "Evaluations", group: "Results", icon: FlaskConical },
  { href: "/feedback", label: "Citizen feedback", group: "Citizens", icon: MessageSquareText },
  { href: "/newsroom", label: "Stories", group: "Content", icon: BookOpen },
  { href: "/ingest", label: "Documents & imports", group: "Content", perm: "ingest.upload", icon: FileStack },
  { href: "/content", label: "Content & lifecycle", group: "Content", icon: Library },
  { href: "/publications", label: "M&E reports", group: "Content", icon: FileStack },
  { href: "/reports", label: "Exports & narratives", group: "Content", icon: FileText },
  { href: "/admin/settings", label: "State settings", group: "Admin", perm: "settings.manage", icon: Cog },
  { href: "/admin/office", label: "M&E office & leadership", group: "Admin", perm: "office.manage", icon: Landmark },
  { href: "/admin/geography", label: "Geography & MDAs", group: "Admin", perm: "settings.manage", icon: Globe },
  { href: "/admin/users", label: "Users & roles", group: "Admin", perm: "users.manage", icon: Users },
  { href: "/admin/ai", label: "AI settings", group: "Admin", perm: "settings.manage", icon: Sparkles },
  { href: "/admin/audit", label: "Audit trail", group: "Admin", perm: "audit.view", icon: ScrollText },
];
export const STAFF_TABS: StaffItem[] = [
  { href: "/dashboard", label: "Overview", group: "", icon: LayoutGrid },
  { href: "/budget", label: "Budget", group: "", icon: Wallet },
  { href: "/projects", label: "Projects", group: "", icon: Route },
  { href: "/results", label: "Results", group: "", icon: Target },
  { href: "/feedback", label: "Citizens", group: "", icon: MessageSquareText },
];
