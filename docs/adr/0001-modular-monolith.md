# ADR 0001: One application with module boundaries, not a package monorepo

Status: accepted

## Context

The brief suggested a monorepo (`apps/web`, `packages/domain`, `packages/simulation-engine`, and
so on) and also said to use one only if package boundaries provide genuine value, and not to
create empty packages.

## Decision

One Next.js application. Server code lives in `src/server/<module>` with a documented dependency
direction (ARCHITECTURE.md). The simulation engine and the assessment engine are pure modules with
no I/O imports.

## Why

- There is one deployable and one team. Package boundaries would add build configuration,
  version alignment and transpilation settings without isolating anything that deploys or
  versions separately.
- The boundaries that matter here are about purity (engine and assessment must not touch the
  database or a model) and about who may talk to a vendor (only `ai/providers`). Those are
  enforced by import discipline and by tests that would fail if broken, at no tooling cost.
- Extraction stays cheap: `src/server/sim` and `src/server/assessment` import nothing from the
  rest of the server, so they can be lifted into packages unchanged.

## When to revisit

- A second deployable appears (a worker for long authoring jobs, a separate scoring service).
- A second team needs to release the engine on its own cadence.
- Import discipline starts failing in review; then add `eslint-plugin-boundaries` first, and
  packages second.
