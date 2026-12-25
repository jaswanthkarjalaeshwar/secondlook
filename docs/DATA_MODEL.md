# Data model

The schema is `src/server/db/schema.ts`; migrations are in `./drizzle`. This page maps the
concepts in the product brief to what is stored, and says why where the mapping is not one table
per concept.

## Concept to storage

| Concept | Stored as | Notes |
|---|---|---|
| Organization | `organizations` | Privacy and retention settings in `settings` |
| User | `users` | |
| OrganizationMembership | columns on `users` (`org_id`, `status`, `department_id`, `team_id`, `primary_vertical`) | See "One organization per user" |
| Department | `departments` | One vertical each |
| Team | `teams` | Belongs to a department |
| Role | `roles` + `role_grants` | A grant gives a user a role, optionally scoped to one department |
| Permission | `permissions` + `role_permissions` | The catalogue, and which roles hold which keys |
| Additional workspace access | `user_verticals` | Beyond the user's primary vertical |
| Invitation, password link | `account_links` | One-time; the id is the SHA-256 of the token, never the token |
| Saved prompt | `saved_prompts` | Belongs to one person; at most 200 each |
| Scenario | `scenarios` | Identity, ownership, pointer to the live version |
| ScenarioVersion | `scenario_versions` | Immutable once published |
| ScenarioArtifact, ScenarioFact, ScenarioBranch, ScenarioRubric | inside `scenario_versions.definition` | See "The scenario definition is one document" |
| ContentReview | `content_reviews` | One row per submission or review decision |
| ScenarioAssignment | `assignments` + `assignment_learners` | The second table is the completion-rate denominator |
| SimulationSession | `runs` | |
| SimulationEvent | `run_events` | Append-only, ordered by `(run_id, seq)` |
| SimulationAction, SimulationDecision | events of type `action.performed` and `decision.submitted` in `run_events` | See "Actions and decisions are events" |
| EvaluationResult | `assessments` | One per completed run, with rubric and engine versions |
| Competency | `competencies` | The catalogue rubric criteria draw from |
| LearnerProgress | computed from `assessments` | See "Progress is derived" |
| AgentExecution, LLMCall | `trace_spans` (`kind` = `agent` or `llm`) | Provider, model, prompt version, tokens, cost, retries, status |
| AuditEvent | `audit_events` | Sensitive actions by actor and target |
| (supporting) | `sessions`, `chat_messages`, `learner_memory`, `modules`, `rate_limits` | |

## Decisions

### One organization per user

A person belongs to exactly one organization, so membership is columns on `users` and not a
join table. A join table would be the right shape if one identity needed to sign in to several
organizations (consultants, a parent company and its subsidiaries). Nothing in the product needs
that today, and it would add an "active organization" concept to every request. If it becomes
necessary, move `org_id`, `status`, `department_id`, `team_id` and `primary_vertical` into
`organization_memberships` and key sessions on the membership.

### The scenario definition is one document

Artifacts, facts, branches (endings and their conditions) and the rubric live together in
`scenario_versions.definition` as JSON, validated by the Zod schema in `sim/definition.ts`.

- They are one aggregate. A version is authored, validated, reviewed, published and replayed as
  a whole. The consistency rules cross every part (a criterion refers to an artifact; an ending
  refers to a flag an action sets), and they are checked together by `sim/validate.ts`.
- They are immutable once published. Normalising them would buy update and query flexibility that
  a published version must not have.
- Nothing queries inside them with SQL. Reporting reads `assessments`, which stores the
  per-criterion results and the competency each belongs to.

What is normalised out, because it is queried or constrained relationally: the scenario's
vertical and module (`scenarios`), the version's status and reviewers (`scenario_versions`), the
review history (`content_reviews`), and the competency catalogue (`competencies`).

### Actions and decisions are events

A learner action and the final decision are rows in `run_events`, not tables of their own. The
event log is the authoritative record that state, scoring evidence and replay are all derived
from (ADR 0005). Separate tables would duplicate it and could disagree with it. The decision is
also present in the `runs.state` snapshot for fast reads.

### Progress is derived

A learner's progress and competency profile are computed from their `assessments` rows on
request. A stored progress table would be a cache that has to be kept in step with every new
attempt; at this scale the query is a single indexed read per learner. Introduce a materialised
table when a learner's history is large enough for that query to matter.

### Model calls are spans

There is no separate `llm_calls` table. A model call is a `trace_spans` row with `kind = 'llm'`,
which already carries the correlation ids and sits in the same trace as the session's other
operations. That is what lets the operations console show a model call in the context of the
session it belonged to.

## Constraints enforced by the database

Beyond primary keys, foreign keys and `NOT NULL`:

| Table | Rule |
|---|---|
| `users` | `status` is one of active, invited, suspended; `email` is stored lower-case and is unique |
| `departments`, `scenarios` | `vertical` is one of the four known verticals |
| `role_permissions` | `permission` must exist in `permissions` |
| `scenario_versions` | `status` is a known state; `version` is positive; `(scenario_id, version)` is unique; a published or superseded version has a publication time and a reviewer |
| `scenarios` | `(org_id, key)` is unique |
| `assignments` | `mode` and `target_type` are known values |
| `assignment_learners` | `status` is a known value; it is `completed` exactly when `completed_at` is set |
| `runs` | `mode` and `status` are known values; a run that is not active or paused has an end time; `assignment_id` references an assignment |
| `run_events` | `(run_id, seq)` is the primary key; `(run_id, command_id)` is unique |
| `assessments` | one per run; `score` is 0 to 100; `confidence` is 1 to 5; `reliance` and `ai_recommendation_safety` are known values |
| `content_reviews` | `decision` is a known value |
| `account_links` | `purpose` is invite or reset |
| `saved_prompts` | `uses` is not negative |

These are tested in `tests/integration/platform.test.ts` ("data model constraints and seed").

Tenant scoping (`org_id` on every tenant-owned table) is enforced in the service layer. Row-level
security is the planned second layer; see IMPLEMENTATION_STATUS.md.

## Changing the model

Edit `schema.ts`, run `pnpm db:generate`, read the generated SQL, and commit it. If existing rows
would violate a new constraint, add the backfill by hand in the migration before the constraint,
as `0001` does for the permission catalogue. Never edit a migration that has been applied
anywhere.
