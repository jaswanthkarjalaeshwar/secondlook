# ADR 0003: Bounded single-call agents behind a gateway; no agent framework yet

Status: accepted. The agent boundaries still hold. The part about not installing Mastra was
superseded when the four agents were moved onto one runtime; see "Update" at the end.

## Context

The brief names Mastra for workflows "that genuinely benefit from agent orchestration", lists four
possible agents, and also says: do not introduce unnecessary agent frameworks, avoid unconstrained
multi-agent conversations, and do not install libraries for appearance.

## Decision

The four agents exist as plain functions in `src/server/ai`:

| Agent | Shape | Fallback with no provider |
|---|---|---|
| AI coworker | One streamed completion per learner message | Authored reply matched by topic |
| Coaching | One JSON completion over approved feedback | Deterministic note from the rubric |
| Scenario authoring | One JSON completion for narrative fields | Blank typed template |
| Scenario QA | Deterministic checks, plus one advisory JSON completion | Deterministic checks only |

All calls go through `gateway.ts`. Mastra is not installed.

## Why

Each agent is a single model call with a validated result. None plans, loops, calls tools, hands
off to another agent, or needs durable workflow state. A framework would add a dependency, a
second abstraction over the provider, and a second tracing path, and would orchestrate nothing.

The properties the brief wants from the agent layer are properties of the boundary, and they are
implemented and tested directly:

- The coworker cannot read hidden evaluation material: the prompt builder never receives it
  (`tests/unit/engine.test.ts`, "the coworker prompt carries no rubric, verdicts or endings").
- The coworker cannot execute tools: it has none. Proposed actions come from the scenario and
  require the learner's approval.
- No agent owns authority: scoring, state and publishing are deterministic code.

## When to adopt Mastra

When a workflow needs at least one of: multiple model steps with intermediate state, tool calls
chosen by the model, suspend and resume across a human approval, or retries of individual steps.
The first likely candidate is authoring: research the company context, draft documents, run QA,
revise, then pause for a human. At that point implement it as a Mastra workflow whose steps call
`gateway.ts`, keep `LlmProvider` as the only vendor seam, and keep the publish gate deterministic.

## Update: one runtime

`@mastra/core` is installed. Each of the four agents is now a small workflow in
`src/server/ai/workflows` (`coworker.ts`, `coaching.ts`, `authoring.ts`, `qa.ts`) with typed steps,
run through `runtime.ts`, which records one span per workflow. What this decision protects did not
change: a step reaches a model only through `gateway.ts`, every step has a result without a model, no
agent has tools, and scoring, state and publishing stay deterministic code. The coworker's turn is
still a single model call, with a check of the reply before it is stored.
