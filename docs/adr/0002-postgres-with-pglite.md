# ADR 0002: PostgreSQL everywhere, embedded locally with PGlite, accessed through Drizzle

Status: accepted

## Context

PostgreSQL is the system of record. The product must also run from a fresh clone with no setup,
and the development machine it was built on has no Docker and no PostgreSQL server.

## Decision

- One schema (`src/server/db/schema.ts`) and one set of SQL migrations (`./drizzle`).
- With `DATABASE_URL` set, the app uses `node-postgres` against a real server.
- Without it, the app uses PGlite: PostgreSQL compiled to WebAssembly, running in-process and
  persisted to `.data/pglite`. Tests use the same engine in memory.
- Drizzle is the only ORM. Both drivers are typed as one `PgDatabase`.

## Why

- Local and production run the same SQL dialect, types and migrations. SQLite locally would have
  meant two dialects and bugs that only appear in production.
- Integration tests exercise real PostgreSQL semantics (transactions, `ON CONFLICT`, primary key
  conflicts used for event ordering) in about five seconds with nothing to install.

## Consequences and limits

- PGlite is single-process. It is for local development, demos and tests. Production, and any
  deployment with more than one server instance, must set `DATABASE_URL`.
- Migrations run on boot. For a multi-instance production deployment set `DB_MIGRATE_ON_BOOT=0`
  and run migrations as a release step.
- Tenant isolation is enforced in the service layer today. PostgreSQL row-level security keyed on
  a session variable is the planned second layer (see IMPLEMENTATION_STATUS.md); it was not added
  because PGlite and pooled connections need different session handling and a half-applied RLS
  policy is worse than none.
