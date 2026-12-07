/** Target record types for table uploads, their fields and header synonyms used for rule-based mapping. */
import { normHeader } from "../csv";

export type TableTarget = "budget_line" | "project" | "milestone" | "payment" | "indicator_actual";
export const TABLE_TARGETS: TableTarget[] = ["budget_line", "project", "milestone", "payment", "indicator_actual"];
export const TARGET_LABEL: Record<TableTarget, string> = { budget_line: "Budget lines", project: "Projects", milestone: "Milestones", payment: "Payments / certificates", indicator_actual: "Indicator values" };

export interface FieldDef { key: string; label: string; required?: boolean; type?: "number" | "date" | "text"; synonyms: string[] }

export const FIELDS: Record<TableTarget, FieldDef[]> = {
  budget_line: [
    { key: "code", label: "Line code", required: true, synonyms: ["code", "line_code", "budget_code", "item_code", "head", "subhead"] },
    { key: "description", label: "Description", required: true, synonyms: ["description", "item", "details", "line", "narration", "budget_item"] },
    { key: "mda", label: "MDA (code or name)", required: true, synonyms: ["mda", "mda_code", "ministry", "agency", "department", "organisation", "organization"] },
    { key: "programme", label: "Programme", synonyms: ["programme", "program", "programme_code", "program_code"] },
    { key: "sector", label: "Sector", synonyms: ["sector", "sector_code"] },
    { key: "area", label: "Area (code or name)", synonyms: ["lga", "area", "location", "ward", "lga_code", "area_code"] },
    { key: "econ", label: "Economic classification", synonyms: ["econ", "economic", "economic_code", "classification", "econ_code", "type"] },
    { key: "appropriation", label: "Appropriation", required: true, type: "number", synonyms: ["appropriation", "approved", "approved_budget", "budget", "original_budget", "amount"] },
    { key: "revised", label: "Revised budget", type: "number", synonyms: ["revised", "revised_budget", "supplementary", "final_budget"] },
    { key: "released", label: "Released to date", type: "number", synonyms: ["released", "release", "releases", "cash_backing", "warrant"] },
    { key: "spent", label: "Spent to date", type: "number", synonyms: ["spent", "expenditure", "actual", "actual_expenditure", "utilised", "utilized"] },
  ],
  project: [
    { key: "code", label: "Project code", required: true, synonyms: ["code", "project_code", "project_id", "ref"] },
    { key: "title", label: "Title", required: true, synonyms: ["title", "project", "project_title", "name", "project_name", "description"] },
    { key: "mda", label: "MDA (code or name)", required: true, synonyms: ["mda", "ministry", "agency", "implementing_mda", "executing_agency"] },
    { key: "sector", label: "Sector", synonyms: ["sector"] },
    { key: "area", label: "Area (code or name)", synonyms: ["lga", "area", "location", "ward", "community"] },
    { key: "contractor", label: "Contractor", synonyms: ["contractor", "contractor_name", "vendor", "company"] },
    { key: "contract_sum", label: "Contract sum", type: "number", synonyms: ["contract_sum", "contract_value", "cost", "amount", "value", "contract_amount"] },
    { key: "start_date", label: "Start date", type: "date", synonyms: ["start", "start_date", "commencement", "date_awarded", "award_date"] },
    { key: "end_date", label: "End date", type: "date", synonyms: ["end", "end_date", "completion", "completion_date", "due_date"] },
    { key: "status", label: "Status", synonyms: ["status", "state", "stage"] },
    { key: "progress", label: "Physical progress %", type: "number", synonyms: ["progress", "physical_progress", "percent_complete", "completion_percent", "completion"] },
    { key: "lat", label: "Latitude", type: "number", synonyms: ["lat", "latitude", "gps_lat", "y"] },
    { key: "lng", label: "Longitude", type: "number", synonyms: ["lng", "lon", "long", "longitude", "gps_lng", "x"] },
  ],
  milestone: [
    { key: "project_code", label: "Project code", required: true, synonyms: ["project_code", "project", "code", "project_id"] },
    { key: "title", label: "Milestone", required: true, synonyms: ["milestone", "title", "activity", "deliverable", "task"] },
    { key: "weight", label: "Weight", type: "number", synonyms: ["weight", "weighting", "share"] },
    { key: "due_date", label: "Due date", type: "date", synonyms: ["due", "due_date", "deadline", "target_date"] },
    { key: "progress", label: "Progress %", type: "number", synonyms: ["progress", "percent", "complete", "completion"] },
  ],
  payment: [
    { key: "project_code", label: "Project code", required: true, synonyms: ["project_code", "project", "code", "project_id"] },
    { key: "certificate_no", label: "Certificate no.", required: true, synonyms: ["certificate", "certificate_no", "cert_no", "ipc", "voucher", "voucher_no", "reference"] },
    { key: "date", label: "Date", required: true, type: "date", synonyms: ["date", "payment_date", "paid_on", "value_date"] },
    { key: "amount", label: "Amount", required: true, type: "number", synonyms: ["amount", "paid", "payment", "value", "sum"] },
    { key: "status", label: "Status", synonyms: ["status"] },
  ],
  indicator_actual: [
    { key: "indicator_code", label: "Indicator code", required: true, synonyms: ["indicator", "indicator_code", "code", "kpi", "kpi_code"] },
    { key: "period", label: "Period", required: true, synonyms: ["period", "year", "quarter", "reporting_period"] },
    { key: "value", label: "Value", required: true, type: "number", synonyms: ["value", "actual", "achieved", "result", "figure"] },
    { key: "area", label: "Area (code or name)", synonyms: ["lga", "area", "location"] },
    { key: "sex", label: "Disaggregation: sex", synonyms: ["sex", "gender"] },
    { key: "age_group", label: "Disaggregation: age group", synonyms: ["age", "age_group", "age_band"] },
    { key: "notes", label: "Notes", synonyms: ["notes", "remarks", "comment", "comments", "source"] },
  ],
};

/** Rule-based mapping: field key -> header (exact synonym first, then contains). */
export function suggestMappingRules(headers: string[], target: TableTarget): Record<string, string> {
  const norm = headers.map((h) => ({ h, n: normHeader(h) }));
  const used = new Set<string>();
  const out: Record<string, string> = {};
  for (const f of FIELDS[target]) {
    const exact = norm.find((x) => !used.has(x.h) && (f.synonyms.includes(x.n) || x.n === f.key));
    const part = exact ?? norm.find((x) => !used.has(x.h) && f.synonyms.some((s) => s.length > 3 && x.n.includes(s)));
    if (part) { out[f.key] = part.h; used.add(part.h); }
  }
  return out;
}

/** Which target fits these headers best (share of required fields mapped). */
export function guessTarget(headers: string[]): { target: TableTarget; score: number } {
  let best = { target: "project" as TableTarget, score: -1 };
  for (const t of TABLE_TARGETS) {
    const m = suggestMappingRules(headers, t);
    const req = FIELDS[t].filter((f) => f.required);
    const score = req.filter((f) => m[f.key]).length / req.length + Object.keys(m).length * 0.01;
    if (score > best.score) best = { target: t, score };
  }
  return best;
}

export function parseNumber(v: string): number | null {
  if (!v) return null;
  let s = v.replace(/[^0-9.,\-()]/g, "");
  const neg = /^\(.*\)$/.test(s);
  s = s.replace(/[()]/g, "").replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) && s !== "" ? (neg ? -n : n) : null;
}

export function parseDate(v: string): string | null {
  if (!v) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v.trim());
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}
