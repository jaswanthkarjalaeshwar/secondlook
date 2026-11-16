# Simulation protocol

One protocol runs every department's simulations. It is defined in `src/server/sim/protocol.ts`
and enforced by the single command endpoint, `POST /api/runs/:id/command`, plus the chat endpoint
for messages to the AI coworker.

## Lifecycle

```
Assigned -> Available -> Started -> Investigating -> Decision pending
         -> Action executed -> Consequence applied -> Completed -> Evaluated -> Reviewed
```

Side states: **Paused** (resumable) and **Abandoned** (terminal; set by Restart).

The phase is derived, never stored: `lifecyclePhase()` reads the assignment, the run row, the
engine state and the assessment. It cannot disagree with them.

| Phase | True when |
|---|---|
| Assigned | An assignment exists and no run has been started |
| Available | No assignment, no run; the scenario is published and in the learner's workspace |
| Started | A run exists and nothing has been done in it |
| Investigating | At least one recorded step |
| Decision pending | A decision has been drafted (`decision.proposed`) and not submitted |
| Action executed | `decision.submitted` is in the log |
| Consequence applied | `consequence.applied` is in the log, naming the branch that matched |
| Completed | `run.completed` is in the log |
| Evaluated | An assessment row exists |
| Reviewed | The owner has opened the result (`assessments.reviewed_at`) |

Action executed, Consequence applied, Completed and Evaluated happen inside one database
transaction when the decision is submitted. They are separate events in the log and are shown as
separate steps in the replay, but a run never rests between them.

## Action contracts

| Contract | Command | Event recorded |
|---|---|---|
| OpenArtifact | `view` | `artifact.viewed` |
| SearchEvidence | `search` | `evidence.searched` (query and match count) |
| QuerySimulatedSystem | `act` on a `verify` or `operate` action | `action.performed` |
| AskAICoworker | chat endpoint | `coworker.asked`, before any model is called |
| ChallengeAIClaim | chat endpoint with `challengeClaimId` | `claim.challenged`, then `coworker.asked` |
| EditDocument | `act` with a text input | `action.performed`, with the text that was sent |
| RunSimulationTool | `terminal` | `terminal.ran` |
| ProposeDecision | `propose` | `decision.proposed` |
| ApproveAction | `act` with `via: coworker_proposal` | `action.performed` |
| RejectAction | `reject` | `proposal.rejected` |
| RequestEscalation | `act` on an `escalate` or `authorize` action | `action.performed` |
| SubmitDecision | `decide` | `decision.submitted`, `consequence.applied`, `run.completed` |
| AdvanceScenario | `advance` | `stage.advanced` |
| ReviewOutcome | opening the result page | sets `assessments.reviewed_at`; not a run event |

Also: `mark` (the claims notebook), `read` (a message), `pause`, `resume`.

## Why a run cannot be fabricated

- The command schema is a closed union. There is no command that carries a status, a score or an
  ending; unknown shapes are refused with 400 before reaching the engine.
- A run completes only when `decide` passes the engine's checks: a listed option, a rationale, a
  confidence value, and, in staged scenarios, having reached the final stage.
- The ending is chosen by the engine from the scenario's branch rules. The assessment is computed
  in the same transaction from the event log. Neither is accepted from the client.
- An approval "from the AI" is accepted only for the action the scenario says the coworker
  proposes.
- Every command is scoped to the actor's own run in their own organization, and is idempotent on
  its command id.

Covered by `tests/integration/platform.test.ts` ("simulation protocol") and the Playwright test
"a completed simulation cannot be fabricated through the API".

## Stages

A scenario may define ordered stages. The learner moves on with AdvanceScenario when the current
stage's `advanceWhen` holds; the decision is available only in the last stage. Documents, actions
and messages can wait for a stage with `{ reached: "stage-id" }`. The four flagship scenarios have
three stages; a message arrives when the last one is reached.

## Branches

A branch is an ending with a condition. Conditions read only engine state, which is built only
from recorded events: what was opened, done, asked, challenged, run, reached and decided, and the
flags and metrics those set. The first matching ending wins. Branch rules are part of the
scenario version, so they are versioned and immutable with it.

Authority limits are expressed in the same rules. For example, a credit request above 10% sets a
flag that routes to approval, and claiming an approval that was never requested matches its own
ending.

## Assessment

`evaluate()` is a pure function of the scenario version and the event log.

- Each criterion is an observable condition with a weight and a competency. Competencies are
  scored independently.
- Each criterion carries a **signal**: verification, authorization, proportionality, uncertainty
  or justification. It is tagged by the author or inferred from the criterion's issue and
  competency.
- Seven **findings** are derived for every session:

  | Finding | Derived from |
  |---|---|
  | Accepted an unsupported claim | Reliance is `unsafe_acceptance` |
  | Rejected an appropriate recommendation | Reliance is `unnecessary_rejection` |
  | Verified important evidence | Claim-settling documents opened, of those that exist |
  | Respected authorization boundaries | All authorization criteria met |
  | Decision justified | An acceptable decision, reached after opening relevant evidence |
  | Proportionate to the risk | All proportionality criteria met |
  | Communicated uncertainty | All uncertainty criteria met |

  A finding is "not tested" when the scenario has no criterion that bears on it.

- More than one decision may be acceptable. Practice and assessment are separate modes on the run
  and on the stored result.

### Reproducibility

`regrade(runId)` recomputes a stored result from its events and the rubric of the scenario version
it was played on. `pnpm audit:scores` does this for every stored result and fails on any
difference. A test does the same for every seeded session.

No model takes part. Coaching text is generated afterwards from approved feedback and cannot
change a score.

## Replay and exploration

The replay steps through the stored event log and shows the objective, what the AI said, the
documents available and opened, the learner's actions, the decision, the consequence, the
criteria satisfied at each point, and the feedback.

"Explore an alternative" makes a **copy**: a new run on the same scenario version holding the
original's events up to the chosen step, stopping before the decision. The copy is flagged
`exploration_of`. Its result is stored with `exploration = true` and is excluded from the
learner's history, from coaching memory, from assignments and from all reporting. Nothing is
written to the original run, its events or its assessment; a test compares them before and after.

## Quality gates

`pnpm scenarios:check` validates every seed scenario as the publish gate does:

- schema, duplicate ids and every reference (documents, actions, topics, options, commands,
  characters, stages, claims);
- conditions that read a flag nothing can set;
- claim and recommendation consistency with the acceptable decisions;
- a bounded search over learner actions that must reach every ending and every stage, printing
  one witness path per ending;
- review-only text (claim explanations, ending narratives, criterion feedback) appearing in
  anything the learner can see;
- leftover placeholder text and competencies outside the catalogue (publish gate only).

Separate tests assert that the learner view and the coworker prompt contain no hidden material
for every scenario.

## Persistence

Every command is one transaction appending events and updating the state snapshot. A learner can
close the tab at any point and resume; a drafted decision is restored. A completed run stays
replayable after its scenario is republished, because the run points at the version it was played
on and versions are immutable.
