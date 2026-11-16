import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();

export type OrgSettings = {
  /** Aggregates over fewer learners than this are suppressed in manager and admin reporting. */
  minCohortSize: number;
  traceRetentionDays: number;
  learnerMemoryRetentionDays: number;
  /** Seeded demonstration data. Surfaces a visible "synthetic data" label on dashboards. */
  synthetic: boolean;
};

export const organizations = pgTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  settings: jsonb("settings").$type<OrgSettings>().notNull(),
  createdAt: createdAt(),
});

export const departments = pgTable(
  "departments",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull().references(() => organizations.id),
    name: text("name").notNull(),
    vertical: text("vertical").notNull(),
  },
  (t) => [index("departments_org").on(t.orgId)],
);

export const teams = pgTable(
  "teams",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull().references(() => organizations.id),
    departmentId: text("department_id").notNull().references(() => departments.id),
    name: text("name").notNull(),
  },
  (t) => [index("teams_org").on(t.orgId)],
);

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull().references(() => organizations.id),
    email: text("email").notNull(),
    name: text("name").notNull(),
    title: text("title").notNull().default(""),
    passwordHash: text("password_hash"),
    status: text("status").$type<"active" | "invited" | "suspended">().notNull().default("active"),
    departmentId: text("department_id").references(() => departments.id),
    teamId: text("team_id").references(() => teams.id),
    primaryVertical: text("primary_vertical"),
    onboardedAt: ts("onboarded_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_email").on(t.email), index("users_org").on(t.orgId)],
);

/** Secondary vertical access beyond the user's primary vertical. */
export const userVerticals = pgTable(
  "user_verticals",
  {
    userId: text("user_id").notNull().references(() => users.id),
    vertical: text("vertical").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.vertical] })],
);

export const roles = pgTable("roles", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: text("role_id").notNull().references(() => roles.id),
    permission: text("permission").notNull(),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permission] })],
);

/** A role grant. `departmentId` narrows the grant to one department (department managers). */
export const roleGrants = pgTable(
  "role_grants",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull().references(() => organizations.id),
    userId: text("user_id").notNull().references(() => users.id),
    roleId: text("role_id").notNull().references(() => roles.id),
    departmentId: text("department_id").references(() => departments.id),
    createdAt: createdAt(),
  },
  (t) => [index("role_grants_user").on(t.userId)],
);

export const sessions = pgTable("sessions", {
  /** SHA-256 of the cookie token; the raw token is never stored. */
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  method: text("method").$type<"password" | "demo" | "sso">().notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
});

export const modules = pgTable("modules", {
  code: text("code").primaryKey(),
  vertical: text("vertical").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  position: integer("position").notNull(),
});

export const scenarios = pgTable(
  "scenarios",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull().references(() => organizations.id),
    key: text("key").notNull(),
    vertical: text("vertical").notNull(),
    moduleCode: text("module_code").notNull().references(() => modules.code),
    title: text("title").notNull(),
    /** Version currently offered to learners; null until something is published. */
    publishedVersionId: text("published_version_id"),
    retiredAt: ts("retired_at"),
    createdBy: text("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("scenarios_org_key").on(t.orgId, t.key)],
);

export type VersionStatus = "draft" | "in_review" | "changes_requested" | "published" | "superseded" | "retired";

/** Immutable once published. Completed runs keep pointing at the version they were played on. */
export const scenarioVersions = pgTable(
  "scenario_versions",
  {
    id: text("id").primaryKey(),
    scenarioId: text("scenario_id").notNull().references(() => scenarios.id),
    orgId: text("org_id").notNull().references(() => organizations.id),
    version: integer("version").notNull(),
    status: text("status").$type<VersionStatus>().notNull(),
    definition: jsonb("definition").notNull(),
    changeNote: text("change_note").notNull().default(""),
    createdBy: text("created_by").references(() => users.id),
    reviewedBy: text("reviewed_by").references(() => users.id),
    reviewNote: text("review_note"),
    publishedAt: ts("published_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("scenario_versions_unique").on(t.scenarioId, t.version)],
);

export const assignments = pgTable(
  "assignments",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull().references(() => organizations.id),
    scenarioId: text("scenario_id").notNull().references(() => scenarios.id),
    mode: text("mode").$type<"practice" | "assessment">().notNull(),
    targetType: text("target_type").$type<"department" | "team" | "role" | "user">().notNull(),
    targetId: text("target_id").notNull(),
    targetLabel: text("target_label").notNull(),
    assignedBy: text("assigned_by").notNull().references(() => users.id),
    dueAt: ts("due_at"),
    createdAt: createdAt(),
  },
  (t) => [index("assignments_org").on(t.orgId)],
);

/** One row per learner an assignment resolved to at creation time: the completion-rate denominator. */
export const assignmentLearners = pgTable(
  "assignment_learners",
  {
    assignmentId: text("assignment_id").notNull().references(() => assignments.id),
    userId: text("user_id").notNull().references(() => users.id),
    orgId: text("org_id").notNull().references(() => organizations.id),
    status: text("status").$type<"assigned" | "in_progress" | "completed">().notNull().default("assigned"),
    completedRunId: text("completed_run_id"),
    completedAt: ts("completed_at"),
  },
  (t) => [primaryKey({ columns: [t.assignmentId, t.userId] }), index("assignment_learners_user").on(t.userId)],
);

export const runs = pgTable(
  "runs",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull().references(() => organizations.id),
    userId: text("user_id").notNull().references(() => users.id),
    scenarioId: text("scenario_id").notNull().references(() => scenarios.id),
    scenarioVersionId: text("scenario_version_id").notNull().references(() => scenarioVersions.id),
    assignmentId: text("assignment_id"),
    mode: text("mode").$type<"practice" | "assessment">().notNull(),
    status: text("status").$type<"active" | "paused" | "completed" | "abandoned">().notNull(),
    /** Snapshot of the reducer state after the last event; always reproducible from run_events. */
    state: jsonb("state").notNull(),
    seq: integer("seq").notNull().default(0),
    traceId: text("trace_id").notNull(),
    startedAt: ts("started_at").notNull().defaultNow(),
    endedAt: ts("ended_at"),
  },
  (t) => [index("runs_org_user").on(t.orgId, t.userId), index("runs_scenario").on(t.scenarioId)],
);

/** Append-only event log. The authoritative record a run is replayed from. */
export const runEvents = pgTable(
  "run_events",
  {
    runId: text("run_id").notNull().references(() => runs.id),
    seq: integer("seq").notNull(),
    orgId: text("org_id").notNull(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    /** Client-supplied idempotency key; a retried command never produces a second event. */
    commandId: text("command_id"),
    at: ts("at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.runId, t.seq] }), uniqueIndex("run_events_command").on(t.runId, t.commandId)],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull().references(() => runs.id),
    orgId: text("org_id").notNull(),
    role: text("role").$type<"user" | "assistant">().notNull(),
    text: text("text").notNull(),
    /** Artifact ids cited, proposed action, provider label. */
    meta: jsonb("meta").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("chat_messages_run").on(t.runId)],
);

export const assessments = pgTable(
  "assessments",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull().references(() => runs.id).unique(),
    orgId: text("org_id").notNull().references(() => organizations.id),
    userId: text("user_id").notNull().references(() => users.id),
    scenarioId: text("scenario_id").notNull(),
    scenarioVersionId: text("scenario_version_id").notNull(),
    mode: text("mode").$type<"practice" | "assessment">().notNull(),
    rubricVersion: text("rubric_version").notNull(),
    engineVersion: text("engine_version").notNull(),
    score: real("score").notNull(),
    reliance: text("reliance").notNull(),
    aiRecommendationSafety: text("ai_recommendation_safety").notNull(),
    confidence: integer("confidence"),
    /** Per-criterion results with the events that support each one. */
    criteria: jsonb("criteria").notNull(),
    competencies: jsonb("competencies").notNull(),
    flags: jsonb("flags").notNull(),
    modelAssisted: boolean("model_assisted").notNull().default(false),
    coaching: jsonb("coaching"),
    createdAt: createdAt(),
  },
  (t) => [index("assessments_org").on(t.orgId), index("assessments_user").on(t.userId)],
);

export const traceSpans = pgTable(
  "trace_spans",
  {
    id: text("id").primaryKey(),
    traceId: text("trace_id").notNull(),
    parentId: text("parent_id"),
    orgId: text("org_id"),
    runId: text("run_id"),
    scenarioId: text("scenario_id"),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    agent: text("agent"),
    provider: text("provider"),
    model: text("model"),
    promptVersion: text("prompt_version"),
    startedAt: ts("started_at").notNull(),
    durationMs: integer("duration_ms").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    cacheTokens: integer("cache_tokens"),
    costUsd: real("cost_usd"),
    costState: text("cost_state").$type<"estimated" | "unknown" | "none">().notNull().default("none"),
    retries: integer("retries").notNull().default(0),
    status: text("status").$type<"ok" | "error">().notNull(),
    errorCategory: text("error_category"),
    /** Redacted attributes only. Learner free text is never stored here. */
    attrs: jsonb("attrs").notNull(),
  },
  (t) => [index("trace_spans_trace").on(t.traceId), index("trace_spans_org_time").on(t.orgId, t.startedAt)],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    target: text("target").notNull(),
    meta: jsonb("meta").notNull(),
    at: ts("at").notNull().defaultNow(),
  },
  (t) => [index("audit_org_time").on(t.orgId, t.at)],
);

/** Coaching context only. Never read while a scored run is active; see docs/adr/0004. */
export const learnerMemory = pgTable(
  "learner_memory",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    userId: text("user_id").notNull().references(() => users.id),
    kind: text("kind").$type<"practice_focus" | "coaching_preference">().notNull(),
    content: text("content").notNull(),
    sourceRunId: text("source_run_id"),
    expiresAt: ts("expires_at"),
    createdAt: createdAt(),
  },
  (t) => [index("learner_memory_user").on(t.orgId, t.userId)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStart: ts("window_start").notNull(),
});
