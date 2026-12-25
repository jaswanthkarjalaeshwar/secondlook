# Architecture

SecondLook is a modular monolith: one Next.js application, one PostgreSQL database, and a set of
server modules with enforced dependency direction. See [ADR 0001](docs/adr/0001-modular-monolith.md)
for why it is one deployable and not a monorepo of packages or a set of services.

## Layers and ownership

```
src/app/                  Routes, pages, server actions, route handlers. No business rules.
src/components/           React components. Receive data as props; never query the database.
src/server/
  sim/                    The simulation engine. Pure, deterministic, no I/O (except service.ts).
    definition.ts           Typed, versioned scenario schema (Zod). Owns the shape of content.
    engine.ts               decide / evolve / replay. Owns state transitions.
    validate.ts             Publish-gate checks. Owns "is this scenario consistent".
    view.ts                 Learner projection. Owns "what may reach a browser mid-session".
    timeline.ts, review.ts  Human-readable log and post-run review.
    service.ts              The only module that reads or writes runs and run events.
  assessment/             evaluate.ts. Owns scores. Pure. No model, no database.
  ai/                     Everything that talks to a language model.
    gateway.ts              Timeouts, retries, token and cost accounting, tracing.
    providers/              One file per vendor. Nothing else imports a vendor.
    coworker-prompt.ts      What the simulated colleague may know, and its scripted replies.
    coworker.ts, agents.ts  Entry points for the coworker, coaching, authoring and QA agents.
    workflows/              The four agents as typed steps, each with a deterministic fallback.
  auth/                   Sessions, accounts and links, permissions, rate limiting. Owns "who is this and may they".
  content/                Atlas world data, the 72 shipped scenarios, the scenario lifecycle service.
  prompts/                Saved prompts and the starters.
  admin/                  Assignments, people, retention and erasure.
  analytics/              Reporting queries. Owns every dashboard number.
  memory/                 Learner coaching memory and the organizational knowledge interface.
  obs/                    Tracing and structured logs.
  db/                     Schema, client, migrations, seed.
```

Dependency direction, which code review should hold to:

```
app, components  ->  server/*
server/sim/engine, definition, validate, view   ->  nothing in server (pure)
server/assessment                               ->  server/sim (types and `holds` only)
server/ai                                       ->  server/sim, server/obs
server/sim/service, content, admin, analytics   ->  server/db, server/auth, server/sim, server/obs
```

`sim/engine.ts` and `assessment/evaluate.ts` never import the database, the clock, or `ai/`.
That is what makes replay and scoring reproducible.

The tables behind these modules, and the constraints the database enforces, are described in
[docs/DATA_MODEL.md](docs/DATA_MODEL.md).

The lifecycle, the action contracts and the assessment rules are specified in
[docs/SIMULATION_PROTOCOL.md](docs/SIMULATION_PROTOCOL.md).

## The central rule

**The world is authoritative; the model is a character.**

| Concern | Owner | A language model may |
|---|---|---|
| Facts, documents, branch conditions, consequences | Reviewed scenario definition | not change them |
| World state and transitions | `sim/engine.ts` | not change them |
| Scores and reliance classification | `assessment/evaluate.ts` | not influence them |
| Permissions, tenancy | `auth/` | not see or affect them |
| The coworker's wording | `ai/coworker.ts` | generate it, inside a fenced prompt |
| Coaching note wording | `ai/agents.ts` | rephrase approved feedback |
| Draft narrative for a new scenario | `ai/agents.ts` | draft it, for a human to review |

## How data flows through a simulation

1. **Start.** `beginRun` (server action) calls `sim/service.startRun`. It checks the actor's
   permission and vertical, loads the published scenario version, runs `engine.start`, and inserts
   the run and its first events.
2. **Act.** The workbench posts a command to `POST /api/runs/:id/command`. The handler validates
   it with Zod and calls `service.dispatch`, which loads the run scoped by organization and owner,
   calls `engine.decide(def, state, command)`, and in one transaction appends the events and
   updates the state snapshot. `(run_id, seq)` is the primary key, so concurrent writers cannot
   interleave: the one that loses reads the new state and is decided again. `command_id` makes
   retries idempotent.
3. **Ask the AI.** `POST /api/runs/:id/chat` first records a `coworker.asked` event (which topics
   the message touched), then streams a reply. In scripted mode the reply is authored text. In
   live mode `ai/coworker.buildCoworkerPrompt` builds a prompt from the scenario's public surface
   and the documents the learner has opened, and `ai/gateway.streamChat` calls the provider. The
   assessment depends on the recorded event, never on the model's words.
4. **Decide.** A `decide` command appends `decision.submitted`, picks the first ending whose
   condition holds, appends `run.completed`, and in the same transaction runs
   `assessment.evaluate` and stores the result with its rubric and engine versions.
5. **Review.** `sim/review.reviewData` joins the definition, events and assessment. Only now are
   claim verdicts, explanations, endings and criteria exposed.
6. **Replay.** The replay page steps through the stored events. `engine.replay(events)` equals the
   stored state; a test asserts this for every seed scenario.

## Tenancy and authorization

- Every tenant-owned table carries `org_id`. Every query in `server/*` filters by `actor.orgId`.
  A row from another organization is indistinguishable from a missing row (404, never 403).
- The `Actor` is rebuilt from database rows on each request (`auth/session.loadActor`). Roles are
  rows mapping to permission keys; code checks permissions (`can(actor, "content.review")`), never
  role names. Department managers hold grants scoped to a department.
- Pages call `requireActor()`; route handlers and server actions call `requireActorApi()`. The
  client never decides access. Navigation is built on the server from the actor's permissions.

## How to add a new vertical

1. Add the key to `VERTICALS` in `sim/definition.ts`, its apps to `VERTICAL_APPS`, and its labels
   to `VERTICAL_META`.
2. Add a `--v-<name>` colour token in `globals.css` and the `[data-vertical]` rule; add the label
   to `VERTICAL_LABEL` in `components/ui/basics.tsx`.
3. Add its modules to `content/modules.ts`.
4. Author scenarios (see SCENARIO_AUTHORING.md). No engine, assessment or UI code changes are
   needed unless the vertical needs a new artifact kind.

To add an artifact kind: add its body schema to the union in `definition.ts`, a renderer case in
`components/sim/artifact-view.tsx`, and a text serialisation in `ai/coworker.artifactText`.

## How to add an AI provider

1. Create `src/server/ai/providers/<name>.ts` exporting a function that returns an `LlmProvider`
   (`id`, `model`, `stream`, `price`). Map HTTP failures to `LlmError` categories.
2. Register it in `configuredProvider()` in `gateway.ts`.
3. Add adapter tests with a mocked `fetch`, following `tests/unit/gateway.test.ts`.

Nothing outside `src/server/ai` changes.

## How agent tools are registered

They are not, by design. The AI coworker has no tools. When it "offers" to act, the server
attaches a proposal taken from `coworker.recommendation.proposesAction` in the scenario; the
learner must approve it, and the approval goes through the same `act` command as any other
action. If a future agent needs real tools, each tool must be a typed function in
`src/server/ai/tools/` with its own permission check, an allow-list per agent, and a `tool` span.
See [ADR 0003](docs/adr/0003-bounded-agents-no-framework.md).

## Where model calls originate

Only from `src/server/ai/gateway.ts`, called by `coworker.ts` (chat route) and `agents.ts`
(review page coaching, studio draft creation, studio checks). `grep -r "streamChat\|completeJson" src`
lists every call site.

## Memory

Three kinds, deliberately separate. See [ADR 0004](docs/adr/0004-memory-scoping.md).

| Kind | Store | Scope | Read by |
|---|---|---|---|
| Authoritative state | PostgreSQL tables | Organization | Everything |
| Learner coaching memory | `learner_memory` behind `LearnerMemoryStore` | One learner | That learner's home page and post-run coaching |
| Organizational knowledge | Scenario definitions; `KnowledgeGraph` interface for later | Organization | Scenario authors |

## Decisions worth knowing

- PGlite locally, PostgreSQL in production, one schema: [ADR 0002](docs/adr/0002-postgres-with-pglite.md).
- Four small Mastra workflows behind one gateway, no autonomous agents: [ADR 0003](docs/adr/0003-bounded-agents-no-framework.md). No mem0 or Graphiti: [ADR 0004](docs/adr/0004-memory-scoping.md).
- Event-sourced runs with decide/evolve: [ADR 0005](docs/adr/0005-event-sourced-runs.md).
