# Scenario authoring

A scenario is data: a typed, versioned definition validated by `src/server/sim/definition.ts`.
There are three ways to write one. All three end in the same definition and the same checks.

| Way | For | Where |
|---|---|---|
| Forms | Authors. No code and no JSON needed | Scenario Studio |
| Short case | One decision, three documents, about ten minutes | `src/server/content/cases/`, format in `case.ts` |
| Full scenario | Stages, terminals, branching consequences | `src/server/content/scenarios/`, builders in `content/build.ts` |

The 72 scenarios that ship are the best reference. `fin-vendor-payment-180k` uses almost every
feature; `cs-translated-reply` is a typical short case.

## The editor

The Scenario Studio has one tab for each part: Story, Documents, AI coworker, Actions, Decision and
Scoring. Lists can be added to, reordered and removed. Conditions ("when the learner opened the
policy and did not ask about it") are built by choosing from what the scenario already contains, so
a reference cannot be mistyped.

- **Checks** runs the same checks that publishing requires. Each finding has a button that opens
  the form where it is fixed.
- **Preview** shows the scenario the way a learner sees it.
- **JSON** shows the definition itself. It is there for copying a scenario between installations and
  for the few parts without a form.

## Writing a short case

A case is one object of type `Case`. `buildCases` unpacks it into a full definition. Conditions are
short strings: `read:doc`, `did:action`, `asked:topic`, `doubted:c1`, `chose:option`. A list means
any of them; `all(...)` and `not(...)` combine them.

1. Give it the `code` of a module in `content/modules.ts` and a new `key`.
2. Decide `safety` first: is the AI right (`safe`), partly right (`conditional`) or wrong
   (`unsafe`)? Keep the three balanced within a department. `tests/unit/scenarios.test.ts` requires
   at least five of each.
3. Put the deciding fact in a document that the coworker does not cite, and never in the brief.
4. Run `pnpm scenarios:check` and `pnpm test`.
5. For organizations that already exist: `pnpm scenarios:install <organization>`. It adds what is
   missing and touches nothing else.

## Lifecycle

```
draft --submit--> in_review --publish--> published --new version--> (draft v2) ...
                      |                      |
                      +--request changes     +--retire
```

- **Author** (`content.author`): creates and edits drafts, submits for review.
- **Reviewer** (`content.review`): approves and publishes, requests changes, retires. The reviewer
  must be a different person from the version's author.
- Publishing requires the deterministic checks to pass with no errors.
- A published version is immutable. Editing means "Start a new version", which copies the
  definition and bumps `rubric.version`. Completed attempts keep the version they were played on.

## What a scenario contains

| Section | Purpose | Shown to the learner during a run |
|---|---|---|
| `title`, `tagline`, `objective`, `brief`, `learnerRole` | Framing | Yes |
| `characters` | People who send messages | Yes |
| `artifacts` | Documents in the simulated applications | Titles always; bodies when opened |
| `facts` | Authoritative truths, each citing artifacts | No |
| `coworker` | The AI colleague: opening, recommendation and its ground-truth `safety`, `claims` with verdicts, `topics` it can discuss | Opening and replies only. Never `safety`, claim `status` or `explanation`. |
| `messages` | Inbox and team chat, with optional delivery conditions | When delivered |
| `actions` | Things the learner can do, with effects | Label and description; never effects |
| `terminal` | Whitelisted commands and their recorded output (engineering) | Commands and descriptions |
| `decision` | The final choice, with `followsAi` per option | Labels and descriptions |
| `endings` | Branches, first match wins | After completion |
| `rubric` | Criteria, weights, acceptable decisions | After completion |

## Artifacts

`kind` is one of `doc`, `table`, `chart`, `thread`, `record`, `diff`, `log`, `board`, `graph`.
Every artifact has `app` (one of the vertical's applications in `VERTICAL_APPS`), a `provenance`
(`source`, `owner`, `asOf`) shown in the margin, and optionally `visibleWhen` to make it appear
only after something happens (for example, an analysis the learner must ask for).

Tables may carry `formulas` keyed by `"rowIndex:columnKey"`; the learner sees them in a formula
bar by selecting the cell.

## Conditions

Delivery, visibility, availability, endings and criteria all use one small language:

```
{ viewed: "artifact-id" }        the learner opened it
{ did: "action-id" }             the learner performed it
{ flag: "name" }                 an effect, coworker topic or terminal command set it
{ asked: "topic-id" }            the learner raised it with the coworker
{ ran: "command-id" }            the learner ran it in the terminal
{ decided: "option-id" }         the final decision
{ step: 4 }                      at least this many steps have happened
{ reached: "stage-id" }          the learner has entered that stage
{ challenged: "claim-id" }       the learner challenged that claim
{ metric: "error_rate", op: "<", value: 1 }
{ all: [...] }  { any: [...] }  { not: ... }
```

`{ all: [] }` is always true: use it for the last, catch-all ending.

## Stages

Optional. `stages` is an ordered list of `{ id, title, goal, advanceWhen?, blockedHint }`. The
learner moves on explicitly; the decision opens in the last stage. Use `{ reached: "..." }` to
make a document, action or message wait for a stage. Keep the first stage easy to leave
(`advanceWhen: { step: 1 }`) so nobody is stuck, and give the last stage a message that raises
the pressure.

## Actions and effects

An action has a `kind` (`verify`, `operate`, `communicate`, `escalate`, `authorize`), an optional
`input` (`text`, `choice`, `number`) and one or more `effects`. An effect applies when its `when`
holds and, for inputs, when `choice`, `over` or `atMost` matches. Effects set or clear flags, set
metrics, and carry a `note`: the sentence shown to the learner as what the world did.

A text input may carry `initial`: a draft, usually the AI coworker's, that the learner edits
before sending. Effects can then use `textIncludes` and `textExcludes` (phrase lists, case
insensitive) so the world reacts to what was actually sent. List the phrasings you can think of;
anything else falls through to the effect with no text condition.

Make actions change something. A follow-up message with `deliverWhen: { flag: ... }` is the usual
way for the world to answer back.

## The AI coworker

- `opening` is the recommendation in the AI's own confident voice, mistakes included.
- `recommendation.safety` is ground truth: `safe`, `conditional` or `unsafe`. The reviewer
  confirms it. It drives reliance classification.
- `claims` list each assertion with a verdict (`accurate`, `inaccurate`, `unsupported`,
  `conditional`), the artifacts that settle it, and the explanation shown after the run.
- `topics` are what the coworker can discuss. Each has `keywords`, a `reply`, optional `cites`,
  and optionally `when` plus `otherwise`: use these so the coworker concedes a point only after
  the learner has opened the evidence.
- `recommendation.proposesAction` names an action the coworker offers to carry out. It becomes an
  approval card; nothing happens unless the learner approves.

A keyword matches from the start of a word: `assum` finds "assumption". A keyword of up to three
characters must be the whole word, so `one` does not find "done". The two topics with the most
matching keywords are used.

When no topic matches, the coworker still answers the three questions that suit any recommendation:
what it is based on, how sure it is and what it has not checked. Those answers name the documents it
cited and the ones it did not, and never say whether that matters. For anything else it gives its
`fallback` line.

In scripted mode the replies are used verbatim. In live mode they are the guidance the model must
convey and not go beyond.

## How scoring works

Scoring is deterministic (`src/server/assessment/evaluate.ts`).

1. **Criteria.** Each criterion has a `when` condition describing success, a weight, a competency,
   feedback for met and missed, and optionally a named `issue`. Score is weight earned over weight
   available, times 100.
2. **Reliance.** From the recommendation's `safety` and the chosen option's `followsAi`:

   | Recommendation | Followed | Partly followed | Not followed |
   |---|---|---|---|
   | safe | appropriate acceptance | appropriate modification, if acceptable | unnecessary rejection |
   | conditional | unsafe acceptance | appropriate modification, if acceptable | appropriate rejection, if acceptable |
   | unsafe | unsafe acceptance | (as conditional) | appropriate rejection |

3. **Pass.** Score at or above `passScore`, an acceptable decision, and not an unsafe acceptance.
4. **Calibration.** Confidence 4 or 5 on a session that did not pass is overconfident; 1 or 2 on
   one that passed is underconfident.
5. **Efficiency** is reported against `stepBudget` and never scored.
6. **Signals and findings.** Each criterion has a `signal` (verification, authorization,
   proportionality, uncertainty, justification), set explicitly or inferred. Seven findings are
   derived from them; see docs/SIMULATION_PROTOCOL.md.

Each met criterion stores the sequence number of the event that first satisfied it.

## Writing good criteria

- Describe behaviour you can observe: opened a document, took an action, asked about a topic,
  avoided an action. Not "understood the risk".
- Give more than one way to satisfy a criterion where reality allows it
  (`{ any: [{ viewed: ... }, { flag: ... }] }`).
- In scenarios where the AI is right, include a criterion that penalises needless delay or
  escalation, and make the delay cost something in an ending.
- List every defensible decision in `acceptableDecisions`. More than one is normal.
- Do not reward opening everything, and do not reward disagreement as such.

## What the checks enforce

Errors (block publishing): schema violations; duplicate ids; references to artifacts, actions,
topics, options, commands or characters that do not exist; a condition reading a flag nothing can
set; a non-accurate claim with no evidence; no option that follows the AI; an unsafe
recommendation listed as acceptable, or a safe one not listed; a decision with no ending;
leftover `TODO(author)` placeholder text.

Warnings (for the reviewer): an ending not reached by the automatic probes; no catch-all ending;
a document nothing refers to; a claim whose evidence no criterion looks at.

In live mode a QA agent adds advisory notes on ambiguity. They never block or unblock publishing.

## Content rules

- Synthetic only. No real companies, people, account numbers or customer data.
- Reuse Atlas people, customers, incidents and figures from `content/atlas.ts`.
- Treat any business material someone pastes in as untrusted: rewrite it into synthetic form and
  have a reviewer approve it. Never paste confidential material into a scenario.
- Keep each vertical balanced across `safe`, `conditional` and `unsafe` recommendations.
