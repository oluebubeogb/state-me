/**
 * Database schema. Nothing here is specific to one state: every name, list and label lives in rows
 * (settings, areas, mdas, sectors, fiscal_years ...) written by the setup wizard or a state config file.
 */
import {
  pgTable, pgEnum, text, uuid, timestamp, integer, boolean, jsonb, numeric, doublePrecision, date, index, uniqueIndex, primaryKey, vector, customType,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
/** Embedding size used by the search index (set the embedding model in Admin -> AI to one with this output size). */
export const EMBED_DIM = 768;

const id = () => uuid("id").primaryKey().defaultRandom();
const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updated = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const money = (name: string) => numeric(name, { precision: 20, scale: 2, mode: "number" });

export const roleEnum = pgEnum("role", ["super_admin", "me_directorate", "mda_officer", "field_officer", "lga_officer", "viewer"]);
/** One lifecycle for every content type (projects, budget lines, indicator values, pages, news, MDA profiles ...). */
export const lifecycleEnum = pgEnum("lifecycle", ["draft", "in_review", "published", "archived", "trashed"]);
export const projectStatusEnum = pgEnum("project_status", ["planned", "ongoing", "completed", "suspended", "abandoned"]);

/* ---------------- settings & geography ---------------- */

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updated(),
});

/** Admin hierarchy below the state. `level` is an index into the configured areaLevels list (0 = top, e.g. LGA). */
export const areas = pgTable("areas", {
  id: id(),
  parentId: uuid("parent_id"),
  level: integer("level").notNull(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  /** Materialised path of ids: "/<lga>/<ward>/<community>/" for subtree scoping. */
  path: text("path").notNull(),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  coverMediaId: uuid("cover_media_id"),
  createdAt: created(),
}, (t) => [uniqueIndex("areas_code_uq").on(t.code), index("areas_path_idx").on(t.path), index("areas_parent_idx").on(t.parentId)]);

export const sectors = pgTable("sectors", {
  id: id(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [uniqueIndex("sectors_code_uq").on(t.code)]);

export const mdas = pgTable("mdas", {
  id: id(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  shortName: text("short_name"),
  kind: text("kind").notNull().default("ministry"),
  sectorId: uuid("sector_id").references(() => sectors.id, { onDelete: "set null" }),
  coverMediaId: uuid("cover_media_id"),
  createdAt: created(),
}, (t) => [uniqueIndex("mdas_code_uq").on(t.code)]);

export const fiscalYears = pgTable("fiscal_years", {
  id: id(),
  label: text("label").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  isCurrent: boolean("is_current").notNull().default(false),
  /** Budget figures for a year are on the open-data pages only when the year is published. */
  published: boolean("published").notNull().default(false),
}, (t) => [uniqueIndex("fy_label_uq").on(t.label)]);

export const programmes = pgTable("programmes", {
  id: id(),
  mdaId: uuid("mda_id").notNull().references(() => mdas.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  name: text("name").notNull(),
  description: text("description"),
}, (t) => [uniqueIndex("programmes_code_uq").on(t.mdaId, t.code)]);

export const econClasses = pgTable("econ_classes", {
  id: id(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("recurrent"),
}, (t) => [uniqueIndex("econ_code_uq").on(t.code)]);

/* ---------------- users & governance ---------------- */

export const users = pgTable("users", {
  id: id(),
  username: text("username").notNull(),
  email: text("email"),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash"),
  role: roleEnum("role").notNull().default("viewer"),
  mdaId: uuid("mda_id").references(() => mdas.id, { onDelete: "set null" }),
  areaId: uuid("area_id").references(() => areas.id, { onDelete: "set null" }),
  active: boolean("active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [uniqueIndex("users_username_uq").on(t.username)]);
export type User = typeof users.$inferSelect;

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: created(),
});

export const auditLog = pgTable("audit_log", {
  id: id(),
  actorId: uuid("actor_id"),
  action: text("action").notNull(),
  entityType: text("entity_type"),
  entityId: text("entity_id"),
  before: jsonb("before"),
  after: jsonb("after"),
  meta: jsonb("meta"),
  costUsd: numeric("cost_usd", { precision: 10, scale: 5, mode: "number" }),
  ip: text("ip"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("audit_entity_idx").on(t.entityType, t.entityId), index("audit_at_idx").on(t.at)]);

/* ---------------- budget ---------------- */

export const budgetLines = pgTable("budget_lines", {
  id: id(),
  fiscalYearId: uuid("fiscal_year_id").notNull().references(() => fiscalYears.id, { onDelete: "cascade" }),
  mdaId: uuid("mda_id").notNull().references(() => mdas.id),
  sectorId: uuid("sector_id").references(() => sectors.id),
  programmeId: uuid("programme_id").references(() => programmes.id, { onDelete: "set null" }),
  areaId: uuid("area_id").references(() => areas.id, { onDelete: "set null" }),
  econClassId: uuid("econ_class_id").references(() => econClasses.id),
  code: text("code").notNull(),
  description: text("description").notNull(),
  appropriation: money("appropriation").notNull().default(0),
  revised: money("revised"),
  lifecycle: lifecycleEnum("lifecycle").notNull().default("draft"),
  prevLifecycle: lifecycleEnum("prev_lifecycle"),
  sourceFileId: uuid("source_file_id"),
  sourceRef: text("source_ref"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("bl_fy_idx").on(t.fiscalYearId), index("bl_mda_idx").on(t.mdaId), uniqueIndex("bl_code_uq").on(t.fiscalYearId, t.code)]);

export const budgetReleases = pgTable("budget_releases", {
  id: id(),
  budgetLineId: uuid("budget_line_id").notNull().references(() => budgetLines.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  quarter: integer("quarter").notNull(),
  amount: money("amount").notNull(),
  reference: text("reference"),
  createdAt: created(),
}, (t) => [index("rel_line_idx").on(t.budgetLineId)]);

export const expenditures = pgTable("expenditures", {
  id: id(),
  budgetLineId: uuid("budget_line_id").notNull().references(() => budgetLines.id, { onDelete: "cascade" }),
  projectId: uuid("project_id"),
  date: date("date").notNull(),
  quarter: integer("quarter").notNull(),
  amount: money("amount").notNull(),
  description: text("description"),
  reference: text("reference"),
  createdAt: created(),
}, (t) => [index("exp_line_idx").on(t.budgetLineId)]);

/* ---------------- projects ---------------- */

export const contractors = pgTable("contractors", {
  id: id(),
  name: text("name").notNull(),
  regNo: text("reg_no"),
  phone: text("phone"),
  email: text("email"),
  createdAt: created(),
});

export const projects = pgTable("projects", {
  id: id(),
  code: text("code").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  mdaId: uuid("mda_id").notNull().references(() => mdas.id),
  sectorId: uuid("sector_id").references(() => sectors.id),
  areaId: uuid("area_id").references(() => areas.id, { onDelete: "set null" }),
  fiscalYearId: uuid("fiscal_year_id").references(() => fiscalYears.id, { onDelete: "set null" }),
  budgetLineId: uuid("budget_line_id").references(() => budgetLines.id, { onDelete: "set null" }),
  contractorId: uuid("contractor_id").references(() => contractors.id, { onDelete: "set null" }),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  contractSum: money("contract_sum").notNull().default(0),
  startDate: date("start_date"),
  endDate: date("end_date"),
  status: projectStatusEnum("status").notNull().default("planned"),
  /** Latest verified physical progress (0-100). */
  physicalProgress: doublePrecision("physical_progress").notNull().default(0),
  lastProgressAt: timestamp("last_progress_at", { withTimezone: true }),
  coverMediaId: uuid("cover_media_id"),
  lifecycle: lifecycleEnum("lifecycle").notNull().default("draft"),
  prevLifecycle: lifecycleEnum("prev_lifecycle"),
  sourceFileId: uuid("source_file_id"),
  sourceRef: text("source_ref"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [uniqueIndex("projects_code_uq").on(t.code), index("projects_mda_idx").on(t.mdaId), index("projects_area_idx").on(t.areaId)]);

export const milestones = pgTable("milestones", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  weight: doublePrecision("weight").notNull().default(1),
  dueDate: date("due_date"),
  progress: doublePrecision("progress").notNull().default(0),
  completedAt: date("completed_at"),
  sortOrder: integer("sort_order").notNull().default(0),
  sourceFileId: uuid("source_file_id"),
  sourceRef: text("source_ref"),
});

export const payments = pgTable("payments", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  milestoneId: uuid("milestone_id").references(() => milestones.id, { onDelete: "set null" }),
  certificateNo: text("certificate_no").notNull(),
  date: date("date").notNull(),
  amount: money("amount").notNull(),
  status: text("status").notNull().default("certified"),
  sourceFileId: uuid("source_file_id"),
  sourceRef: text("source_ref"),
  createdAt: created(),
});

export const siteVisits = pgTable("site_visits", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  officerId: uuid("officer_id").references(() => users.id, { onDelete: "set null" }),
  clientId: text("client_id"),
  visitedAt: timestamp("visited_at", { withTimezone: true }).notNull(),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  accuracyM: doublePrecision("accuracy_m"),
  physicalProgress: doublePrecision("physical_progress"),
  observations: text("observations"),
  issues: text("issues"),
  rating: text("rating"),
  /** submitted -> verified | rejected */
  status: text("status").notNull().default("submitted"),
  verifiedBy: uuid("verified_by"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  reviewNote: text("review_note"),
  createdAt: created(),
}, (t) => [uniqueIndex("visits_client_uq").on(t.clientId), index("visits_project_idx").on(t.projectId)]);

/** Photos and evidence files attached to any record. */
export const media = pgTable("media", {
  id: id(),
  ownerType: text("owner_type").notNull(),
  ownerId: uuid("owner_id").notNull(),
  key: text("key").notNull(),
  thumbKey: text("thumb_key"),
  contentType: text("content_type").notNull(),
  filename: text("filename"),
  size: integer("size"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  takenAt: timestamp("taken_at", { withTimezone: true }),
  caption: text("caption"),
  /** AI-written description used by search (suggested; staff may edit caption). */
  aiCaption: text("ai_caption"),
  /** before | during | after, for project photo timelines. */
  stage: text("stage"),
  /** Approved for public display (with the owner also published). */
  approved: boolean("approved").notNull().default(false),
  /** Metadata-free public copy (EXIF/GPS stripped). Public pages never serve `key`. */
  publicKey: text("public_key"),
  phash: text("phash"),
  uploadedBy: uuid("uploaded_by"),
  createdAt: created(),
}, (t) => [index("media_owner_idx").on(t.ownerType, t.ownerId), index("media_phash_idx").on(t.phash)]);

/** Project updates / news / pages / MDA profiles / programme descriptions: one table, one lifecycle. */
export const contentItems = pgTable("content_items", {
  id: id(),
  kind: text("kind").notNull(), // page | news | mda_profile | programme_description | project_update | evaluation_finding
  title: text("title").notNull(),
  slug: text("slug"),
  body: text("body").notNull().default(""),
  mdaId: uuid("mda_id").references(() => mdas.id, { onDelete: "set null" }),
  areaId: uuid("area_id").references(() => areas.id, { onDelete: "set null" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  programmeId: uuid("programme_id").references(() => programmes.id, { onDelete: "set null" }),
  evaluationId: uuid("evaluation_id"),
  lifecycle: lifecycleEnum("lifecycle").notNull().default("draft"),
  prevLifecycle: lifecycleEnum("prev_lifecycle"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  authorId: uuid("author_id"),
  sourceFileId: uuid("source_file_id"),
  sourceRef: text("source_ref"),
  /** Featured headlines show first on the public home page and news list. */
  featured: boolean("featured").notNull().default(false),
  coverMediaId: uuid("cover_media_id"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("content_kind_idx").on(t.kind, t.lifecycle)]);

/* ---------------- periodic M&E reports (annual / quarterly / monthly) ---------------- */

export const reportPeriodEnum = pgEnum("report_period", ["annual", "quarterly", "monthly"]);

/**
 * Published M&E reports by period. Same lifecycle as other content (draft > in_review > published > archived, trash).
 * The PDF is the uploaded file when present, otherwise generated from the body on download.
 */
export const meReports = pgTable("me_reports", {
  id: id(),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  periodType: reportPeriodEnum("period_type").notNull(),
  year: integer("year").notNull(),
  quarter: integer("quarter"),
  month: integer("month"),
  summary: text("summary").notNull().default(""),
  body: text("body").notNull().default(""),
  highlights: jsonb("highlights").$type<{ label: string; value: string; note?: string }[]>().notNull().default([]),
  mdaId: uuid("mda_id").references(() => mdas.id, { onDelete: "set null" }),
  sectorId: uuid("sector_id").references(() => sectors.id, { onDelete: "set null" }),
  coverMediaId: uuid("cover_media_id"),
  fileKey: text("file_key"),
  fileName: text("file_name"),
  publisher: text("publisher"),
  lifecycle: lifecycleEnum("lifecycle").notNull().default("draft"),
  prevLifecycle: lifecycleEnum("prev_lifecycle"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  authorId: uuid("author_id"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [uniqueIndex("me_reports_slug_uq").on(t.slug), index("me_reports_period_idx").on(t.periodType, t.year, t.lifecycle)]);

/** Public leadership list (e.g. the executive, the head of the M&E office, commissioners), admin-managed. */
export const leaders = pgTable("leaders", {
  id: id(),
  name: text("name").notNull(),
  title: text("title").notNull(),
  grouping: text("grouping").notNull().default("executive"), // executive | office | cabinet
  bio: text("bio"),
  photoMediaId: uuid("photo_media_id"),
  sortOrder: integer("sort_order").notNull().default(0),
  visible: boolean("visible").notNull().default(true),
  createdAt: created(),
  updatedAt: updated(),
});

/* ---------------- results framework ---------------- */

export const resultNodes = pgTable("result_nodes", {
  id: id(),
  parentId: uuid("parent_id"),
  level: text("level").notNull(), // goal | outcome | output
  code: text("code").notNull(),
  title: text("title").notNull(),
  mdaId: uuid("mda_id").references(() => mdas.id, { onDelete: "set null" }),
  sectorId: uuid("sector_id").references(() => sectors.id, { onDelete: "set null" }),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [uniqueIndex("result_code_uq").on(t.code)]);

export const indicators = pgTable("indicators", {
  id: id(),
  resultNodeId: uuid("result_node_id").references(() => resultNodes.id, { onDelete: "set null" }),
  mdaId: uuid("mda_id").references(() => mdas.id, { onDelete: "set null" }),
  code: text("code").notNull(),
  name: text("name").notNull(),
  unit: text("unit").notNull().default("number"),
  direction: text("direction").notNull().default("increase"),
  baselineValue: doublePrecision("baseline_value"),
  baselinePeriod: text("baseline_period"),
  frequency: text("frequency").notNull().default("annual"),
  disaggregations: jsonb("disaggregations").$type<string[]>().notNull().default([]),
  dataSource: text("data_source"),
  published: boolean("published").notNull().default(true),
}, (t) => [uniqueIndex("indicator_code_uq").on(t.code)]);

export const indicatorTargets = pgTable("indicator_targets", {
  indicatorId: uuid("indicator_id").notNull().references(() => indicators.id, { onDelete: "cascade" }),
  period: text("period").notNull(),
  value: doublePrecision("value").notNull(),
}, (t) => [primaryKey({ columns: [t.indicatorId, t.period] })]);

/**
 * Reported values. Lifecycle: draft -> in_review (submitted; verifiedBy set when the M&E directorate checks it)
 * -> published (approved) -> archived; trashed is restorable. `dimension` empty = the headline total.
 */
export const indicatorActuals = pgTable("indicator_actuals", {
  id: id(),
  indicatorId: uuid("indicator_id").notNull().references(() => indicators.id, { onDelete: "cascade" }),
  period: text("period").notNull(),
  value: doublePrecision("value").notNull(),
  dimension: jsonb("dimension").$type<Record<string, string>>().notNull().default({}),
  areaId: uuid("area_id").references(() => areas.id, { onDelete: "set null" }),
  notes: text("notes"),
  lifecycle: lifecycleEnum("lifecycle").notNull().default("draft"),
  prevLifecycle: lifecycleEnum("prev_lifecycle"),
  submittedBy: uuid("submitted_by"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  verifiedBy: uuid("verified_by"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  approvedBy: uuid("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  reviewNote: text("review_note"),
  sourceFileId: uuid("source_file_id"),
  sourceRef: text("source_ref"),
  createdAt: created(),
}, (t) => [index("actuals_ind_idx").on(t.indicatorId, t.period)]);

export const evaluations = pgTable("evaluations", {
  id: id(),
  title: text("title").notNull(),
  kind: text("kind").notNull().default("process"),
  mdaId: uuid("mda_id").references(() => mdas.id, { onDelete: "set null" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  stage: text("stage").notNull().default("planned"), // planned | tor | fieldwork | completed
  plannedStart: date("planned_start"),
  plannedEnd: date("planned_end"),
  tor: text("tor"),
  findings: text("findings"),
  lifecycle: lifecycleEnum("lifecycle").notNull().default("draft"),
  prevLifecycle: lifecycleEnum("prev_lifecycle"),
  sourceFileId: uuid("source_file_id"),
  createdAt: created(),
});

export const recommendations = pgTable("recommendations", {
  id: id(),
  evaluationId: uuid("evaluation_id").notNull().references(() => evaluations.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  responsibleMdaId: uuid("responsible_mda_id").references(() => mdas.id, { onDelete: "set null" }),
  response: text("response"), // accepted | partially | rejected
  action: text("action"),
  dueDate: date("due_date"),
  status: text("status").notNull().default("open"), // open | in_progress | done
  sourceFileId: uuid("source_file_id"),
  sourceRef: text("source_ref"),
});

/* ---------------- citizen feedback ---------------- */

export const citizenReports = pgTable("citizen_reports", {
  id: id(),
  trackingCode: text("tracking_code").notNull(),
  category: text("category").notNull(),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  mdaId: uuid("mda_id").references(() => mdas.id, { onDelete: "set null" }),
  sectorId: uuid("sector_id").references(() => sectors.id, { onDelete: "set null" }),
  areaId: uuid("area_id").references(() => areas.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  description: text("description").notNull(),
  descriptionEn: text("description_en"),
  language: text("language"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  reporterName: text("reporter_name"),
  phone: text("phone"),
  email: text("email"),
  wantsFollowUp: boolean("wants_follow_up").notNull().default(false),
  urgency: text("urgency").notNull().default("normal"),
  status: text("status").notNull().default("new"), // new | triaged | assigned | in_progress | resolved | closed | rejected
  moderation: text("moderation").notNull().default("pending"), // pending | approved | hidden | spam
  duplicateOf: uuid("duplicate_of"),
  ipHash: text("ip_hash"),
  assignedAt: timestamp("assigned_at", { withTimezone: true }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [uniqueIndex("reports_code_uq").on(t.trackingCode), index("reports_status_idx").on(t.status)]);

export const reportUpdates = pgTable("report_updates", {
  id: id(),
  reportId: uuid("report_id").notNull().references(() => citizenReports.id, { onDelete: "cascade" }),
  status: text("status"),
  note: text("note").notNull(),
  isPublic: boolean("is_public").notNull().default(true),
  actorId: uuid("actor_id"),
  createdAt: created(),
});

/* ---------------- AI, anomalies, narratives ---------------- */

export const aiJobs = pgTable("ai_jobs", {
  id: id(),
  kind: text("kind").notNull(),
  model: text("model").notNull(),
  inputHash: text("input_hash").notNull(),
  input: jsonb("input"),
  output: jsonb("output"),
  status: text("status").notNull().default("running"),
  error: text("error"),
  costUsd: numeric("cost_usd", { precision: 10, scale: 5, mode: "number" }).notNull().default(0),
  entityType: text("entity_type"),
  entityId: text("entity_id"),
  requestedBy: uuid("requested_by"),
  createdAt: created(),
}, (t) => [index("ai_hash_idx").on(t.kind, t.inputHash)]);

/** AI output waiting for a person. Nothing is applied until someone accepts it. */
export const aiSuggestions = pgTable("ai_suggestions", {
  id: id(),
  kind: text("kind").notNull(), // report.triage | visit.photos | narrative | anomaly.explain | ingest.mapping
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  payload: jsonb("payload").notNull(),
  source: text("source").notNull().default("rules"), // rules | ai
  status: text("status").notNull().default("pending"), // pending | accepted | rejected
  decidedBy: uuid("decided_by"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("sugg_entity_idx").on(t.entityType, t.entityId)]);

export const anomalies = pgTable("anomalies", {
  id: id(),
  rule: text("rule").notNull(), // spend_vs_progress | payment_above_progress | stalled | overdue
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  budgetLineId: uuid("budget_line_id").references(() => budgetLines.id, { onDelete: "cascade" }),
  severity: text("severity").notNull().default("medium"),
  message: text("message").notNull(),
  data: jsonb("data"),
  status: text("status").notNull().default("open"), // open | confirmed | dismissed
  decidedBy: uuid("decided_by"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [uniqueIndex("anomaly_uq").on(t.rule, t.projectId)]);

export const narratives = pgTable("narratives", {
  id: id(),
  kind: text("kind").notNull(), // budget_quarter | project_status | executive_brief
  period: text("period").notNull(),
  scope: jsonb("scope").$type<Record<string, string>>().notNull().default({}),
  body: text("body").notNull(),
  source: text("source").notNull().default("rules"),
  lifecycle: lifecycleEnum("lifecycle").notNull().default("draft"),
  prevLifecycle: lifecycleEnum("prev_lifecycle"),
  authorId: uuid("author_id"),
  approvedBy: uuid("approved_by"),
  createdAt: created(),
  updatedAt: updated(),
});

/* ---------------- document ingestion ---------------- */

export const sourceFiles = pgTable("source_files", {
  id: id(),
  filename: text("filename").notNull(),
  key: text("key").notNull(),
  contentType: text("content_type").notNull(),
  fileType: text("file_type").notNull(), // csv | xlsx | xls | pdf | docx
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  /** public files can be downloaded from open-data pages; private ones only by authorised roles in scope. */
  visibility: text("visibility").notNull().default("private"),
  mdaId: uuid("mda_id").references(() => mdas.id, { onDelete: "set null" }),
  areaId: uuid("area_id").references(() => areas.id, { onDelete: "set null" }),
  fiscalYearId: uuid("fiscal_year_id").references(() => fiscalYears.id, { onDelete: "set null" }),
  intent: text("intent").notNull().default("auto"), // auto | budget_lines | projects | milestones | payments | indicator_actuals | narrative
  status: text("status").notNull().default("queued"), // queued | processing | extracted | failed
  error: text("error"),
  /** Extracted content: { kind: "table", sheets: [{name, headers, rows}] } or { kind: "text", pages: [string] } */
  extracted: jsonb("extracted"),
  uploadedBy: uuid("uploaded_by"),
  createdAt: created(),
}, (t) => [index("src_mda_idx").on(t.mdaId)]);

/** One proposed record from a source file, waiting in the review queue. */
export const ingestItems = pgTable("ingest_items", {
  id: id(),
  sourceFileId: uuid("source_file_id").notNull().references(() => sourceFiles.id, { onDelete: "cascade" }),
  targetType: text("target_type").notNull(), // budget_line | project | milestone | payment | indicator_actual | content_item | recommendation | evaluation_finding
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  sourceRef: text("source_ref").notNull(), // "sheet:Sheet1 row:4" | "page:3"
  status: text("status").notNull().default("pending"), // pending | approved | rejected
  errors: jsonb("errors").$type<string[]>().notNull().default([]),
  createdRecordType: text("created_record_type"),
  createdRecordId: uuid("created_record_id"),
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("ingest_src_idx").on(t.sourceFileId, t.status)]);

/** Column mapping chosen for a table upload (AI- or rule-suggested, confirmed by a person). */
export const ingestMappings = pgTable("ingest_mappings", {
  sourceFileId: uuid("source_file_id").primaryKey().references(() => sourceFiles.id, { onDelete: "cascade" }),
  targetType: text("target_type").notNull(),
  sheet: text("sheet"),
  mapping: jsonb("mapping").$type<Record<string, string>>().notNull(),
  suggestedBy: text("suggested_by").notNull().default("rules"),
  confirmedBy: uuid("confirmed_by"),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
});


/* ---------------- stories ---------------- */

export interface StoryQuote { text: string; by: string; role?: string; mediaId?: string }
export interface StoryLinks { projects: string[]; mdas: string[]; areas: string[]; indicators: string[] }
export interface StorySource { type: "site_visit" | "source_file" | "citizen_report" | "project"; id: string; label: string }

/** Impact stories, beneficiary voices, before-and-after and field-visit narratives. Same lifecycle as all content. */
export const stories = pgTable("stories", {
  id: id(),
  kind: text("kind").notNull().default("impact"), // impact | voice | before_after | field_visit
  title: text("title").notNull(),
  slug: text("slug").notNull(),
  dek: text("dek").notNull().default(""),
  /** Paragraphs separated by blank lines. Figures: [[measure?filters|label]] render as live drill-down numbers. */
  body: text("body").notNull().default(""),
  quotes: jsonb("quotes").$type<StoryQuote[]>().notNull().default([]),
  heroMediaId: uuid("hero_media_id"),
  beforeMediaId: uuid("before_media_id"),
  afterMediaId: uuid("after_media_id"),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  mdaId: uuid("mda_id").references(() => mdas.id, { onDelete: "set null" }),
  areaId: uuid("area_id").references(() => areas.id, { onDelete: "set null" }),
  links: jsonb("links").$type<StoryLinks>().notNull().default({ projects: [], mdas: [], areas: [], indicators: [] }),
  sources: jsonb("sources").$type<StorySource[]>().notNull().default([]),
  source: text("source").notNull().default("manual"), // manual | rules | ai
  byline: text("byline"),
  featured: boolean("featured").notNull().default(false),
  lifecycle: lifecycleEnum("lifecycle").notNull().default("draft"),
  prevLifecycle: lifecycleEnum("prev_lifecycle"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  authorId: uuid("author_id"),
  approvedBy: uuid("approved_by"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [uniqueIndex("stories_slug_uq").on(t.slug), index("stories_lc_idx").on(t.lifecycle), index("stories_project_idx").on(t.projectId)]);

/* ---------------- search index ---------------- */

/**
 * One row per searchable record (or per page/row chunk of a document). Permission filtering happens in SQL
 * before ranking: visibility + lifecycle for the public, mda/area scope for staff.
 */
export const searchDocs = pgTable("search_docs", {
  id: id(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  chunk: integer("chunk").notNull().default(0),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  /** Staff URL and public URL ("" when not public). */
  url: text("url").notNull(),
  publicUrl: text("public_url").notNull().default(""),
  sub: text("sub").notNull().default(""),
  facets: jsonb("facets").$type<Record<string, string>>().notNull().default({}),
  /** public | internal */
  visibility: text("visibility").notNull().default("internal"),
  published: boolean("published").notNull().default(false),
  mdaId: uuid("mda_id"),
  areaPath: text("area_path"),
  thumbKey: text("thumb_key"),
  /** Extra condition for private source files: only roles that may view sources. */
  restricted: boolean("restricted").notNull().default(false),
  tsv: tsvector("tsv"),
  embedding: vector("embedding", { dimensions: EMBED_DIM }),
  updatedAt: updated(),
}, (t) => [
  uniqueIndex("search_entity_uq").on(t.entityType, t.entityId, t.chunk),
  index("search_tsv_idx").using("gin", t.tsv),
  index("search_vis_idx").on(t.visibility, t.published),
  index("search_embed_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
]);
