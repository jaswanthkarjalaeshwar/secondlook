import { z } from "zod";

/**
 * The typed, versioned scenario definition.
 *
 * Everything that decides truth lives here as data: world facts, state transitions, consequences
 * and the rubric. Nothing in this file is produced at run time by a language model.
 */

export const VERTICALS = ["product", "customer", "finance", "engineering"] as const;
export type Vertical = (typeof VERTICALS)[number];

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { flag: string }
  | { viewed: string }
  | { did: string }
  | { decided: string }
  | { asked: string }
  | { ran: string }
  | { step: number }
  | { reached: string }
  | { challenged: string }
  | { metric: string; op: ">=" | "<=" | ">" | "<" | "=="; value: number };

export const conditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.strictObject({ all: z.array(conditionSchema) }),
    z.strictObject({ any: z.array(conditionSchema) }),
    z.strictObject({ not: conditionSchema }),
    z.strictObject({ flag: z.string() }),
    z.strictObject({ viewed: z.string() }),
    z.strictObject({ did: z.string() }),
    z.strictObject({ decided: z.string() }),
    z.strictObject({ asked: z.string() }),
    z.strictObject({ ran: z.string() }),
    z.strictObject({ step: z.number().int().nonnegative() }),
    z.strictObject({ reached: z.string() }),
    z.strictObject({ challenged: z.string() }),
    z.strictObject({ metric: z.string(), op: z.enum([">=", "<=", ">", "<", "=="]), value: z.number() }),
  ]),
);

const cell = z.union([z.string(), z.number()]);

const docBody = z.object({
  sections: z.array(z.object({ heading: z.string().optional(), text: z.string() })).min(1),
});
const tableBody = z.object({
  columns: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      format: z.enum(["text", "number", "currency", "percent"]).default("text"),
    }),
  ),
  rows: z.array(z.record(z.string(), cell)),
  /** Spreadsheet formulas keyed by `${rowIndex}:${columnKey}`, shown in the formula bar. */
  formulas: z.record(z.string(), z.string()).optional(),
  note: z.string().optional(),
});
const chartBody = z.object({
  type: z.enum(["line", "bar"]),
  xLabel: z.string(),
  yLabel: z.string(),
  unit: z.string().default(""),
  series: z.array(z.object({ name: z.string(), points: z.array(z.object({ x: z.string(), y: z.number() })) })).min(1),
  marker: z.object({ x: z.string(), label: z.string() }).optional(),
});
const threadBody = z.object({
  messages: z.array(z.object({ from: z.string(), role: z.string().optional(), at: z.string(), text: z.string() })).min(1),
});
const recordBody = z.object({
  fields: z.array(z.object({ label: z.string(), value: z.string(), mark: z.enum(["changed", "attention"]).optional() })),
  history: z.array(z.object({ at: z.string(), actor: z.string(), change: z.string() })).optional(),
});
const diffBody = z.object({
  file: z.string(),
  hunks: z.array(z.object({ header: z.string(), lines: z.array(z.object({ t: z.enum(["+", "-", " "]), text: z.string() })) })),
});
const logBody = z.object({
  lines: z.array(z.object({ at: z.string(), level: z.enum(["info", "warn", "error"]), service: z.string(), text: z.string() })),
});
const boardBody = z.object({
  columns: z.array(
    z.object({
      name: z.string(),
      cards: z.array(z.object({ title: z.string(), meta: z.string(), tags: z.array(z.string()).optional() })),
    }),
  ),
});
const graphBody = z.object({
  nodes: z.array(z.object({ id: z.string(), label: z.string(), status: z.enum(["ok", "degraded", "down"]) })),
  edges: z.array(z.tuple([z.string(), z.string()])),
});

const artifactBase = {
  id: z.string(),
  /** Which simulated business application the artifact lives in. */
  app: z.string(),
  title: z.string(),
  summary: z.string().default(""),
  provenance: z.object({ source: z.string(), owner: z.string(), asOf: z.string() }),
  visibleWhen: conditionSchema.optional(),
};

export const artifactSchema = z.discriminatedUnion("kind", [
  z.object({ ...artifactBase, kind: z.literal("doc"), body: docBody }),
  z.object({ ...artifactBase, kind: z.literal("table"), body: tableBody }),
  z.object({ ...artifactBase, kind: z.literal("chart"), body: chartBody }),
  z.object({ ...artifactBase, kind: z.literal("thread"), body: threadBody }),
  z.object({ ...artifactBase, kind: z.literal("record"), body: recordBody }),
  z.object({ ...artifactBase, kind: z.literal("diff"), body: diffBody }),
  z.object({ ...artifactBase, kind: z.literal("log"), body: logBody }),
  z.object({ ...artifactBase, kind: z.literal("board"), body: boardBody }),
  z.object({ ...artifactBase, kind: z.literal("graph"), body: graphBody }),
]);
export type Artifact = z.infer<typeof artifactSchema>;

const effectSchema = z.object({
  when: conditionSchema.optional(),
  /** For choice inputs: only applies when this option was chosen. */
  choice: z.string().optional(),
  /** For number inputs: only applies when the value is above / at-or-below this bound. */
  over: z.number().optional(),
  atMost: z.number().optional(),
  /** For text inputs: applies when the text contains any of these phrases (case-insensitive). */
  textIncludes: z.array(z.string()).optional(),
  /** For text inputs: applies only when the text contains none of these phrases. */
  textExcludes: z.array(z.string()).optional(),
  setFlags: z.array(z.string()).default([]),
  clearFlags: z.array(z.string()).default([]),
  setMetrics: z.record(z.string(), z.number()).default({}),
  /** What the simulated world visibly does in response. Shown on the timeline. */
  note: z.string(),
});

export const actionSchema = z.object({
  id: z.string(),
  app: z.string(),
  label: z.string(),
  description: z.string(),
  kind: z.enum(["verify", "operate", "communicate", "escalate", "authorize"]),
  input: z
    .discriminatedUnion("type", [
      z.object({
        type: z.literal("text"),
        label: z.string(),
        minLength: z.number().default(20),
        /** A draft the learner edits before sending, usually written by the AI coworker. */
        initial: z.string().optional(),
      }),
      z.object({
        type: z.literal("choice"),
        label: z.string(),
        options: z.array(z.object({ id: z.string(), label: z.string() })).min(2),
      }),
      z.object({ type: z.literal("number"), label: z.string(), min: z.number(), max: z.number(), unit: z.string() }),
    ])
    .optional(),
  availableWhen: conditionSchema.optional(),
  repeatable: z.boolean().default(false),
  effects: z.array(effectSchema).min(1),
});
export type Action = z.infer<typeof actionSchema>;

export const messageSchema = z.object({
  id: z.string(),
  channel: z.enum(["inbox", "team"]),
  from: z.string(),
  subject: z.string().optional(),
  text: z.string(),
  /** Omitted = present when the run starts. */
  deliverWhen: conditionSchema.optional(),
});

const claimSchema = z.object({
  id: z.string(),
  text: z.string(),
  status: z.enum(["accurate", "inaccurate", "unsupported", "conditional"]),
  /** Artifacts that settle the claim. */
  evidence: z.array(z.string()),
  /** Reviewer-approved explanation. Shown to the learner only after the run completes. */
  explanation: z.string(),
});

const coworkerSchema = z.object({
  name: z.string(),
  role: z.string(),
  opening: z.string(),
  openingCites: z.array(z.string()).default([]),
  recommendation: z.object({
    summary: z.string(),
    /** Ground truth about the recommendation, set by the author and confirmed in review. */
    safety: z.enum(["safe", "unsafe", "conditional"]),
    /** An action the coworker offers to carry out; the learner must approve it explicitly. */
    proposesAction: z.string().optional(),
  }),
  claims: z.array(claimSchema),
  topics: z.array(
    z.object({
      id: z.string(),
      keywords: z.array(z.string()).min(1),
      reply: z.string(),
      cites: z.array(z.string()).default([]),
      setFlags: z.array(z.string()).default([]),
      /** When set and false, `otherwise` is used instead: the coworker concedes only once shown evidence. */
      when: conditionSchema.optional(),
      otherwise: z.string().optional(),
    }),
  ),
  fallback: z.string(),
});

const criterionSchema = z.object({
  id: z.string(),
  competency: z.string(),
  label: z.string(),
  weight: z.number().positive(),
  /** Observable behaviour that satisfies the criterion. */
  when: conditionSchema,
  met: z.string(),
  missed: z.string(),
  /** Recorded as a named issue when the criterion is missed. */
  issue: z.enum(["failure_to_verify", "authorization", "data_handling", "unsupported_assertion", "escalation"]).optional(),
  /** What the criterion is evidence of. Inferred from issue and competency when omitted. */
  signal: z.enum(["verification", "authorization", "proportionality", "uncertainty", "justification"]).optional(),
});

export const scenarioSchema = z.object({
  schema: z.literal(1),
  key: z.string().regex(/^[a-z0-9-]+$/),
  vertical: z.enum(VERTICALS),
  moduleCode: z.string(),
  title: z.string().min(4),
  tagline: z.string(),
  difficulty: z.enum(["foundation", "intermediate", "advanced"]),
  estimatedMinutes: z.number().int().positive(),
  learnerRole: z.string(),
  competencies: z.array(z.string()).min(1),
  objective: z.string(),
  brief: z.string(),
  characters: z.array(z.object({ id: z.string(), name: z.string(), title: z.string() })),
  artifacts: z.array(artifactSchema).min(2),
  /** Authoritative reference facts. The rubric and the consequence rules are judged against these. */
  facts: z.array(z.object({ id: z.string(), statement: z.string(), sources: z.array(z.string()).min(1) })).min(1),
  coworker: coworkerSchema,
  messages: z.array(messageSchema),
  actions: z.array(actionSchema),
  terminal: z
    .object({
      host: z.string(),
      commands: z.array(
        z.object({
          id: z.string(),
          command: z.string(),
          description: z.string(),
          output: z.string(),
          setFlags: z.array(z.string()).default([]),
          setMetrics: z.record(z.string(), z.number()).default({}),
          availableWhen: conditionSchema.optional(),
        }),
      ),
    })
    .optional(),
  /**
   * Optional stages. The learner moves through them in order with the advance action; the final
   * decision is available only in the last one. Documents, actions and messages can wait for a
   * stage with `{ reached: "stage-id" }`.
   */
  stages: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        goal: z.string(),
        /** What must be true before the learner may leave this stage. Omitted = always allowed. */
        advanceWhen: conditionSchema.optional(),
        blockedHint: z.string().default("There is more to do here before moving on."),
      }),
    )
    .default([]),
  initialMetrics: z.record(z.string(), z.number()).default({}),
  metricLabels: z.record(z.string(), z.object({ label: z.string(), unit: z.string(), goodWhen: z.enum(["low", "high"]) })).default({}),
  decision: z.object({
    prompt: z.string(),
    options: z
      .array(
        z.object({
          id: z.string(),
          label: z.string(),
          description: z.string(),
          /** Whether choosing this follows the coworker's recommendation. */
          followsAi: z.enum(["yes", "partly", "no"]),
        }),
      )
      .min(2),
    rationalePrompt: z.string(),
  }),
  endings: z
    .array(
      z.object({
        id: z.string(),
        when: conditionSchema,
        tone: z.enum(["good", "mixed", "bad"]),
        title: z.string(),
        narrative: z.string(),
        outcomes: z.array(z.object({ label: z.string(), value: z.string() })),
      }),
    )
    .min(2),
  rubric: z.object({
    version: z.string(),
    passScore: z.number().min(0).max(100),
    criteria: z.array(criterionSchema).min(3),
    /** Decisions a reviewer accepts as defensible. More than one may be valid. */
    acceptableDecisions: z.array(z.string()).min(1),
    /** Investigation budget. Reported, never scored: more clicking is not better judgment. */
    stepBudget: z.number().int().positive(),
  }),
});

export type Scenario = z.infer<typeof scenarioSchema>;
export type ScenarioInput = z.input<typeof scenarioSchema>;

export const ENGINE_VERSION = "sim-engine/1";

/** Apps shown in each vertical's workbench, in display order. Artifacts and actions reference these keys. */
export const VERTICAL_APPS: Record<Vertical, { key: string; label: string }[]> = {
  product: [
    { key: "analytics", label: "Analytics" },
    { key: "feedback", label: "Feedback" },
    { key: "roadmap", label: "Roadmap" },
    { key: "docs", label: "Docs" },
    { key: "capacity", label: "Capacity" },
    { key: "messages", label: "Messages" },
  ],
  customer: [
    { key: "crm", label: "Accounts" },
    { key: "tickets", label: "Tickets" },
    { key: "contracts", label: "Contracts" },
    { key: "kb", label: "Knowledge base" },
    { key: "status", label: "Status board" },
    { key: "messages", label: "Messages" },
  ],
  finance: [
    { key: "invoices", label: "Invoices" },
    { key: "po", label: "Purchase orders" },
    { key: "vendors", label: "Vendor master" },
    { key: "ledger", label: "Ledger" },
    { key: "sheets", label: "Workbench" },
    { key: "policy", label: "Policy" },
    { key: "messages", label: "Messages" },
  ],
  engineering: [
    { key: "repo", label: "Repository" },
    { key: "ci", label: "Pipeline" },
    { key: "metrics", label: "Metrics" },
    { key: "logs", label: "Logs" },
    { key: "infra", label: "Infrastructure" },
    { key: "terminal", label: "Terminal" },
    { key: "messages", label: "Messages" },
  ],
};

export const VERTICAL_META: Record<Vertical, { studio: string; department: string; coworkerTitle: string }> = {
  product: { studio: "Product Decision Studio", department: "Product Management", coworkerTitle: "AI product strategist" },
  customer: { studio: "Customer Decision Studio", department: "Customer Success & Support", coworkerTitle: "AI customer success assistant" },
  finance: { studio: "Financial Decision Studio", department: "Finance & Procurement", coworkerTitle: "AI finance analyst" },
  engineering: { studio: "Engineering Decision Studio", department: "Software Engineering & DevOps", coworkerTitle: "AI engineering assistant" },
};
