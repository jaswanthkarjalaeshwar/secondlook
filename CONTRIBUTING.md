# Contributing

## Before you start

Read [PRODUCT.md](PRODUCT.md), the invariants in [docs/CONVENTIONS.md](docs/CONVENTIONS.md), and
[docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md). Setup is `pnpm install` and
`pnpm dev`; nothing else is required.

## Workflow

1. Branch from `main`.
2. Make the change with its tests (see "Testing expectations" in docs/CONVENTIONS.md).
3. Run `pnpm verify`. Run `pnpm test:e2e` if you touched a page, a route or a journey.
4. Update documentation that your change makes inaccurate, and the status document if you
   completed or discovered something listed there.
5. Open a pull request that says what changed, why, and how you verified it.

## Conventions

- TypeScript strict. No `any`; narrow `unknown` at boundaries with Zod.
- Server code under `src/server`. Keep the dependency direction in ARCHITECTURE.md.
- Validate inputs where they enter (server action or route handler). Throw `AuthError` for
  access problems and `CommandError` for invalid simulation commands; both map to user-facing
  messages.
- Comments explain why, not what. Document a non-obvious domain or security decision where it
  lives; write an ADR when the decision is structural.
- UI follows [DESIGN.md](DESIGN.md): tokens from `globals.css`, components from
  `src/components/ui`, every status as a word and not only a colour, every control keyboard
  reachable with a visible focus ring, every chart with its data table.
- Copy is plain and specific. Buttons name their action. Errors say what went wrong and what to
  do. No exclamation marks, no em dashes in interface text.

## Database changes

Edit `src/server/db/schema.ts`, run `pnpm db:generate`, and commit the generated SQL in
`./drizzle`. Never edit an applied migration. New tenant-owned tables need `org_id` and every
query against them must filter on it.

## Scenarios, prompts and rubrics

See [SCENARIO_AUTHORING.md](SCENARIO_AUTHORING.md) and the rules in docs/CONVENTIONS.md. A rubric or prompt
change is a versioned change.

## Commits

Clear, conventional messages (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`). The human
maintainer is the author of record: no assistant names or co-author trailers.
