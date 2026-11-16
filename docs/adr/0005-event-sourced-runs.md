# ADR 0005: Runs are event-sourced with a decide / evolve engine

Status: accepted

## Decision

A simulation run is an append-only list of events in `run_events`. The engine is two pure
functions:

- `decide(definition, state, command) -> events` validates a learner command and returns what
  happened. It reads the scenario definition.
- `evolve(state, event) -> state` folds one event into state. It reads nothing else: not the
  definition, not the clock, not a model.

`runs.state` is a snapshot of the fold, kept for fast reads.

## Why

- **Replay is trustworthy.** Because `evolve` depends only on events, `replay(events)` always
  equals the stored state, and a test asserts it for every seed scenario. Each event carries the
  effects that were applied (`setFlags`, `setMetrics`, notes), so a replay of an old run is not
  affected by later edits to a scenario.
- **Scoring is explainable.** The assessment folds the same log to find the first event at which
  each criterion became true, and stores that sequence number as evidence.
- **Review is complete.** What the learner saw, did and was told is the log itself.
- **Concurrency is simple.** `(run_id, seq)` is the primary key, so two writers cannot both
  append position N. `command_id` is unique per run, so a retried request is a no-op.

## Consequences

- Event shapes are a persisted contract. Changing one means writing the new shape alongside the
  old and handling both in `evolve`; never rewrite stored events.
- Scenario versions are immutable once published, and each run records the version it was played
  on, so the definition a run is replayed against never changes.
