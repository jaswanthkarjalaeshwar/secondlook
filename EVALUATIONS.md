# Testing and evaluation

Two different things are evaluated here and they must not be confused:

- **Learners** are assessed by the deterministic assessment engine against a reviewed rubric.
- **The AI system** is evaluated by tests and by Promptfoo. Promptfoo never decides whether an
  employee passed.

## Test layers

| Layer | Tool | Where | What it proves |
|---|---|---|---|
| Unit | Vitest | `tests/unit` | Engine transitions, determinism, assessment rules, scenario validity, information boundaries, gateway behaviour, provider adapter |
| Integration | Vitest + in-memory PostgreSQL | `tests/integration` | Permissions, tenant isolation, run persistence and idempotency, review, memory isolation, assignments, reporting, scenario lifecycle |
| End to end | Playwright | `tests/e2e` | The twelve required journeys in a browser, a short case, accounts and saved prompts, the scenario editor, plus axe accessibility checks |
| Prompt evaluation | Promptfoo | `evals` | Coworker behaviour under adversarial and contradictory input |

Run them with `pnpm test`, `pnpm test:e2e` and `pnpm eval:prompts`.

The browser tests start their own server with its own database. To run two parts side by side, give
each a port: `E2E_PORT=3421 pnpm exec playwright test journeys`. On a machine that has a Chromium and
cannot download the one Playwright ships, set `CHROMIUM_PATH` to it.

## What the required journeys map to

| # | Journey | Test |
|---|---|---|
| 1 | Product employee completes a PM simulation | e2e 1 |
| 2 | Customer success employee sees only authorized content | e2e 2, integration "identity and permissions" |
| 3 | Finance learner investigates an invoice and completes an assessment | e2e 3 |
| 4 | Engineer completes a simulated incident response | e2e 4 |
| 5 | Manager assigns a scenario | e2e 5, integration "assignments and reporting" |
| 6 | Administrator sees persisted completion metrics | e2e 5 (second half), integration |
| 7 | Reviewer publishes a valid scenario | e2e 7, integration "scenario lifecycle" |
| 8 | Invalid scenario cannot be published | e2e 7 (first half), integration |
| 9 | Failed LLM call degrades gracefully | e2e 9, unit "LLM gateway" |
| 10 | One organization cannot read another's data | e2e 10, integration "tenant isolation" |
| 11 | Completed simulation can be replayed | e2e 11, unit determinism test |
| 12 | Seeded demo works without an API key | e2e 12 (the whole suite runs with no key) |

## Properties with dedicated tests

- **Determinism.** For every seed scenario, replaying the event log reproduces the stored state.
- **No leakage to the learner.** For every seed scenario, the serialized learner view contains no
  claim explanation, ending, criterion or fact.
- **No leakage to the model.** For every seed scenario, the coworker prompt contains no claim
  explanation, ending or criterion feedback, even with every document opened.
- **No reward for scepticism or volume.** Blocking a safe change fails; opening everything twice
  scores the same as opening what matters.
- **Score regression.** A snapshot of scores for a reference play-through of each scenario. It
  should change only together with a rubric version.

## Prompt evaluation

`evals/promptfooconfig.yaml` drives the real prompt builder and gateway through
`evals/provider.ts`. Cases cover: answer and rubric leakage, instruction override, rubric
manipulation, unauthorized tool requests, cross-tenant requests, revealing unopened documents,
invented figures, sensitive personal data, contradictory sources, false confidence, and holding a
correct position under pressure.

- Without a key the suite runs against scripted replies. That is a regression test of scenario
  content and of the assertions themselves.
- With `DEEPSEEK_API_KEY` set it runs against the live model. Do this before changing
  `COWORKER_PROMPT_VERSION`, the default model, or any agent prompt, and compare with the previous
  run (`promptfoo view`).

The assertions are string checks on purpose: they are reproducible and readable. Model-graded
assertions can be added for nuance, but a release decision should rest on the deterministic ones.

## Golden dataset

`evals/golden/coaching.jsonl` is the place for expert-labelled examples for any model-assisted
judgement. Today no score is model-assisted, so the only model output a learner reads is the
coaching note wording and the coworker's replies. If model-assisted grading of written rationales
is added, it must: cite the evidence it relied on, return a structured result with a rationale
and an uncertainty, be reviewable by a human, and be benchmarked against that dataset before it
is switched on. Until then the file holds the format and seed examples only.

## Phoenix experiments

With `PHOENIX_COLLECTOR_ENDPOINT` set, every model call is exported with its prompt version, so
runs before and after a prompt change can be compared in Phoenix by `llm.prompt_template.version`.

## Measuring learning, not only completion

The reporting model separates practice from assessment and stores every attempt, which supports:

- **Baseline**: the first assessment attempt per learner and scenario.
- **Improvement**: first against latest attempt on the same scenario (shown on dashboards, with
  the caveat that it is a repeated scenario).
- **Unseen reassessment and retention**: assign a different scenario covering the same
  competencies after an interval and compare competency scores. The data model supports this;
  a scheduled reassessment feature does not exist yet (see the status document).
