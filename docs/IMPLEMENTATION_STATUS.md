# Implementation status

The single place to find what is built, what was verified, what is not done, and what to do
next. Update it whenever a milestone moves.

Last verified: all checks below were run on the commit that introduced this file.

| Check | Result |
|---|---|
| `pnpm typecheck` | Clean |
| `pnpm lint` | Clean |
| `pnpm format:check` | Clean |
| `pnpm test` | 122 tests passing (unit and integration) |
| `pnpm db:init` | Works on a fresh database and upgrades an existing one |
| `pnpm test:e2e` | 15 specs passing: 12 learner and admin journeys, accessibility, the shell, the small-screen workbench, challenge and exploration, and forged-completion attempts |
| `pnpm eval:prompts` | 14 of 14 passing in scripted mode. **Not yet run against a live model.** |
| `pnpm build` | Succeeds |

## Milestone 0: foundations and documentation

- **Implemented:** PRODUCT.md, DESIGN.md, ARCHITECTURE.md, docs/CONVENTIONS.md, SECURITY.md,
  SCENARIO_AUTHORING.md, EVALUATIONS.md, OBSERVABILITY.md, RUNBOOK.md, CONTRIBUTING.md,
  `.env.example`, five ADRs.
- **Decisions:** modular monolith (ADR 0001); PostgreSQL with PGlite locally (ADR 0002).

## Milestone 1: application foundation, identity, tenancy

- **Implemented:** Next.js 16 app, Drizzle schema and migration, one sign-in, database-backed
  sessions, scrypt passwords, roles as rows mapping to permission keys, department-scoped grants,
  secondary workspace access, onboarding, rate limiting, audit log, seeded Atlas organization
  (40 people, 4 departments, 8 teams) and a second organization.
- **Second pass (foundation):** permission and competency catalogues as tables with foreign
  keys; `content_reviews` history shown in the Scenario Studio; database CHECK constraints on
  statuses, modes, verticals, scores and the published-version rule; scenarios must draw
  competencies from the catalogue; synthetic accounts labelled in the shell, sign-in panel and
  people page; Prettier; `pnpm db:init` and `pnpm bootstrap`; docs/DATA_MODEL.md.
- **Tested:** integration suites "identity and permissions", "tenant isolation" and "data model
  constraints and seed"; e2e 2 and 10.
- **Decisions:** which entities are tables and which are not, and why: docs/DATA_MODEL.md.
- **Known limitations:**
  - No SSO implementation. The session model and authorization are ready for it (SECURITY.md).
  - No MFA, no password reset flow, no self-service invitation. Passwords are set with a script.
  - Tenant isolation is enforced in the service layer only; no PostgreSQL row-level security.
  - No Content-Security-Policy header.

## Milestone 2: simulation runtime

- **Implemented:** typed versioned scenario schema; decide/evolve engine; condition language;
  messages that arrive on conditions; actions with typed inputs and effects; whitelisted
  simulated terminal; metrics; branching endings; append-only event log; idempotent commands;
  pause, resume, restart; replay.
- **Tested:** unit "state machine" and "simulated terminal", determinism for all 12 scenarios;
  integration "running a simulation"; e2e 11 and 12.
- **Second pass (simulation and assessment):** one protocol for every department
  (docs/SIMULATION_PROTOCOL.md): a derived ten-phase lifecycle, fourteen typed action contracts,
  and a closed command schema. Stages with an explicit advance; the four flagships have three
  each. New recorded actions: search inside documents, challenge a claim, draft a decision,
  decline an AI proposal. A `consequence.applied` event names the branch that matched. Assessment
  signals and seven findings per session. `regrade` and `pnpm audit:scores` recompute stored
  results. "Explore an alternative" makes a what-if copy of a completed run that is excluded from
  history, memory and reporting. The validator searches for a path to every ending and stage and
  checks for review text leaking into the learner's view; `pnpm scenarios:check` prints the paths.
- **Tested:** integration "simulation protocol" (lifecycle, forged approvals, every stored score
  regraded, exploration leaves the original unchanged, replay after republishing); e2e 3, 14, 15.
- **Known limitations of this pass:**
  - Only the four flagships are staged. The other eight are single-stage by design (shorter
    cases), not by omission of the engine.
  - Assigned and Available are derived for display; there is no stored "made available" event.
  - The written rationale is still not scored. "Decision justified" means an acceptable decision
    reached after opening relevant evidence, which is a deterministic proxy.
  - The reachability search is bounded (6,000 states). For the seed scenarios it is exhaustive
    enough to reach every ending; a much larger scenario could get a warning instead of proof.
  - An exploration starts from a step before the decision. It cannot branch from the middle of a
    chat reply, and chat history is not copied into it.
- **Decisions:** event-sourced runs (ADR 0005).
- **Known limitations:** terminal scrollback is browser state and is lost on reload (the commands
  themselves are recorded and appear in the timeline). No time pressure or real-time clock.

## Milestone 3: workbench and AI coworker interface

- **Implemented:** three-panel resizable workbench; per-department applications; nine artifact
  renderers (document, sortable and filterable table with formula bar, chart with data table,
  thread, record with history, diff, filterable log, board, dependency graph); document search;
  messages; action dialogs; decision form with rationale and confidence; live timeline; AI
  coworker built on assistant-ui primitives with streaming, cancel, source chips, and approval
  cards for proposed actions; command palette and keyboard shortcuts.
- **Second pass (workplace experience):**
  - Shell top bar: department and role, search, open-session link, assigned-work progress, help,
    notifications drawn from persisted work, account menu. Navigation becomes a drawer below 1024px.
  - Atlas handbook (`/atlas`): company figures, segments, named accounts, work in progress,
    policies and a searchable directory.
  - Workbench: a desk landing state; side-by-side document compare; actions that open in place
    instead of a modal; AI drafts the learner edits before sending, with consequences decided by
    what was actually sent; a claims notebook where the learner records their read of each AI
    claim with evidence attached (recorded as events, never scored, shown beside the truth in the
    results); a collapsible bottom drawer for activity and status; a one-surface-at-a-time layout
    for small screens.
  - Content: an editable PRD and problem statement (Product), an editable customer acknowledgement
    (Customer Success), a recorded explanation on the vendor record (Finance), an AI-drafted
    incident update to revise (Engineering).
- **Tested:** e2e 1, 3, 4, 9, 12, plus "the shell shows where you are" and "the workbench adapts
  to a small screen"; unit "editable drafts and the claim notebook"; axe checks on the workbench.
- **Reviewed in a browser:** Product and Engineering workbenches at 1440px, the learner home and
  the Engineering workbench at 375px. Defects found and fixed: component classes overriding
  responsive utilities, the phone header collapsing the title, filled rings missing in the
  activity log, a duplicated person in the directory. Customer Success and Finance workbenches
  were exercised by the browser tests, not inspected by eye in this pass.
- **Known limitations:**
  - Phones can play a simulation, but wide tables and side-by-side compare scroll inside their
    container and are more comfortable from tablet width up.
  - "Undo" exists only where the scenario defines it (placing a hold removes a queued payment;
    a rollback reverses a deploy). There is no general undo of a recorded action, by design.
  - Text effects match phrases the author listed. A reply that makes the same promise in
    different words is not caught; this is deterministic and reviewable, and it is limited.
  - The department pages are a scenario list and module catalogue. The per-department
    "overview" surfaces first planned (product overview, account dashboard, financial overview,
    service health) exist as documents inside scenarios, not as standing dashboards outside one.
  - assistant-ui message branching and editing are not exposed, since an edited message would
    need its recorded event reconciled.
  - A chat reply interrupted by a reload is kept as far as it got; the stream is not resumed.

## Milestone 4: four departments, twelve scenarios

- **Implemented:** 12 playable scenarios, three per department: one flagship, one where the AI is
  right (`safe`), one where it is partly right (`conditional`). 72-module catalogue; modules
  without a published scenario are shown as "Not yet authored".
- **Tested:** every scenario passes publish validation; reliance and score regression tests.
- **Known limitations:** 60 of 72 modules have no scenario. Cross-functional scenarios (one
  incident seen from several departments in a single run) are not built; shared Atlas data makes
  them possible.

## Milestone 5: assessment, progress, dashboards, assignments, authoring

- **Implemented:** deterministic assessment with per-criterion evidence, reliance classification,
  calibration, named issues, immutable rubric versions; results page; learner progress and
  competency profile; manager and organization dashboards with numerators, denominators, time
  range filters and small-group suppression; assignments by department, team, job title or
  person with due dates and completion tracking; Scenario Studio with drafting, checks, review by
  a second person, publishing, versioning and retirement; people and role management; data
  export and coaching-note deletion.
- **Tested:** unit "assessment"; integration "assignments and reporting", "scenario lifecycle",
  "learner memory"; e2e 5, 7.
- **Known limitations:**
  - **Scenario Studio:** the Story tab edits narrative fields as a form. Documents, facts, claims,
    actions, branches, endings and the rubric are edited as JSON in the Definition tab, with
    validation by path. There is no visual branch builder or artifact editor yet.
  - **Model-assisted grading does not exist.** The written rationale is stored and shown to the
    learner but is not scored. All scoring is rule-based.
  - Dashboards aggregate in application code. Fine for thousands of sessions; move to SQL views
    before that grows by orders of magnitude.
  - "Cohort" comparisons are by department and team only; there is no free-form cohort object.
  - Improvement is measured as first against latest attempt on the same scenario. Scheduled
    unseen reassessment and long-term retention measurement are not built.
  - Assignments resolve to people when created; someone who joins a team later is not added.
  - No in-product hard-delete of a learner's sessions (SQL procedure in RUNBOOK.md).

## Milestone 6: runtime AI, agents, observability, evaluation, memory

- **Implemented:** provider abstraction and gateway (validation, timeout, bounded retry with
  backoff, rate-limit handling, cancellation, token accounting, cost estimation with explicit
  unknown state, prompt versions, tracing); DeepSeek adapter; scripted provider; graceful
  degradation; coworker, coaching, authoring and QA agents with deterministic fallbacks; trace
  store, AI operations console and per-session trace view; OpenTelemetry export to Phoenix with
  OpenInference attributes; Promptfoo suite; learner memory with retention, export and deletion.
- **Tested:** unit "LLM gateway" and "DeepSeek adapter" with controlled mocks; e2e 9;
  Promptfoo in scripted mode.
- **Known limitations, stated plainly:**
  - **The live DeepSeek path has not been exercised against the real API.** No key was available
    during development. The adapter is tested against mocked HTTP responses built from the
    published API format. Before relying on it: set a key, run a simulation, and run
    `pnpm eval:prompts`.
  - **Phoenix export has not been verified against a running Phoenix instance.** The exporter is
    wired and initializes; nobody has looked at the spans in Phoenix yet.
  - **Mastra, mem0 and Graphiti are not installed.** This is a decision, not an omission: no
    current workflow needs orchestration, extracted memory or a temporal graph. The reasons and
    the conditions for adopting each are in ADR 0003 and ADR 0004, and the seams
    (`LearnerMemoryStore`, `KnowledgeGraph`, single-call agents behind the gateway) are in place.
  - No scheduled job purges traces or expired memory; retention is a setting plus SQL in the
    runbook.
  - In scripted mode the coworker matches questions by keyword, so an off-topic or unusually
    phrased question gets its fallback line or a loosely related authored reply.
  - The golden dataset for model-assisted judgements holds three seed examples, not expert labels.

## Milestone 7: hardening and review

- **Done:** security headers; input validation on every mutation; audit events; axe checks with
  no serious or critical violations on landing, sign-in, dashboards, people, studio, learner home
  and workbench; reduced-motion
  support; keyboard shortcuts; production build verified.
- **Not done:** usability testing with real users; a full manual screen-reader pass; load testing;
  deployment (no hosting target has been chosen); dark theme (a deliberate omission, see
  DESIGN.md).

## Next recommended engineering action

In order:

1. **Exercise the live model path.** Add a DeepSeek key, play each flagship once, read the
   traces in `/ops`, and run `pnpm eval:prompts` against the live model. Fix what it finds in
   `ai/coworker.ts` and bump `COWORKER_PROMPT_VERSION`.
2. **Add row-level security** as a second tenancy layer, with a test that a query without the
   organization setting returns nothing.
3. **Build the visual scenario editor** for artifacts and the rubric, so authors do not need the
   JSON tab. The schema and validation are already the hard part.
4. **Add the trace and memory purge job** and an in-product learner erasure action.
5. **Author the next scenarios**, prioritising a cross-functional one that reuses INC-2291
   (reporting exports) across Product, Customer Success and Engineering.
