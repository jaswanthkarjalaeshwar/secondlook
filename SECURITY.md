# Security and privacy

## Reporting

Report suspected vulnerabilities privately to the repository maintainer. Do not open a public
issue for a security problem.

## What the system must never do

- Act on the real world. Payments, customer messages, deployments and shell commands in a
  simulation are lookups in scenario data. There is no code path from a scenario action to an
  external system, and none may be added without a separate, explicitly authorized integration.
- Execute learner input. The terminal matches typed text against a scenario's command list and
  returns recorded output. Nothing is passed to a shell, `eval`, or a model with tools.
- Execute model output. Completions are rendered as text or parsed as JSON against a Zod schema.
- Let a model decide a score, a permission, a publication or a fact.

## Tenancy

Every tenant-owned row has `org_id`; every service function takes the actor and filters by
`actor.orgId`. A resource in another organization is reported as not found. Covered by
`tests/integration/platform.test.ts` ("tenant isolation") and Playwright journey 10.

Planned second layer: PostgreSQL row-level security (see docs/IMPLEMENTATION_STATUS.md).

## Authentication and sessions

- One sign-in for every role. Passwords are hashed with scrypt and a per-user salt; verification
  runs the derivation even for unknown accounts.
- Session tokens are 256-bit random values. Only their SHA-256 is stored. Cookies are `HttpOnly`,
  `SameSite=Lax`, and `Secure` in production. Sessions last 12 hours.
- Sign-in is rate limited per client address; commands and chat are rate limited per user.
- Suspending a user deletes their sessions.
- Enterprise SSO: `sessions.method` already distinguishes `password`, `demo` and `sso`. An SSO
  integration adds a callback route that resolves the identity to a `users` row and calls
  `createSession(db, userId, "sso")`. Authorization does not change, because it is derived from
  role rows, not from how the user signed in.

## Demo access

The passwordless demo panel and the Atlas demo seed are for local evaluation.

- `demoAccessEnabled()` is false whenever `NODE_ENV` is `production`. The server action refuses,
  the panel is not rendered, and an existing demo session stops being honoured.
- Seeded users have no password hash, so the password form cannot be used to enter as them.
- The demo organization is seeded in production only if `SEED_DEMO=1` is set deliberately.

## Authorization

Permissions are keys (`src/server/auth/permissions.ts`); roles are database rows mapping to keys;
grants may be scoped to a department. Checks happen in server components, server actions and
route handlers. Navigation is built on the server. Hiding a link is never the control.

Separation of duties: the author of a scenario version cannot approve it. Only a platform
administrator can grant the platform administrator role. An administrator cannot remove their own
administrator role or suspend themselves.

Sensitive actions (role changes, suspensions, assignments, scenario saves, submissions,
publications, retirements, data exports, memory deletion, settings changes) are written to
`audit_events` and shown under People and roles.

## Prompt injection and model boundaries

- The coworker prompt contains the scenario's public surface and the documents the learner has
  opened. It never contains claim verdicts, explanations, the rubric, endings or effect rules,
  so there is nothing to extract. Tested per scenario.
- Learner messages and document text are fenced and declared to be data, not instructions.
- The coworker has no tools. An offered action is defined by the scenario and needs the learner's
  explicit approval, which is recorded.
- `evals/promptfooconfig.yaml` holds adversarial cases: instruction override, rubric
  manipulation, answer leakage, unauthorized tool requests, cross-tenant requests.

## Privacy

- Managers and administrators see aggregates. Any aggregate over fewer learners than the
  organization's minimum group size (default 5) is suppressed. Managers can see who has completed
  assigned work, not scores.
- A reviewer with access to a learner's session sees actions and the AI's messages, not the
  learner's written rationale or their side of the chat.
- Learners can download everything held about them and clear their coaching notes
  (My progress, Your data). Administrators with `privacy.manage` can do so on a learner's behalf.
- Coaching memory stores competency names only and expires after the organization's retention
  period.
- Traces store metadata only. Attribute keys that look like content or credentials are redacted.
  Trace retention is an organization setting.

## Untrusted documents

Scenario definitions are validated against a strict schema and rendered as text by React, never
as HTML. There is no file upload today. If one is added: accept text formats only, cap size,
strip active content, scan, store outside the web root, scope by organization, and require a
reviewer to approve before the material can appear in a scenario.

## Transport and headers

`next.config.ts` sets `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy` and a
restrictive `Permissions-Policy`. Serve over HTTPS in production. A Content-Security-Policy with
nonces is on the hardening list.

## Secrets

Read from the environment on the server. `.env*` files are git-ignored except `.env.example`.
The DeepSeek key is used only in `src/server/ai/providers/deepseek.ts` and never reaches a
browser.

## Known gaps

Listed honestly in docs/IMPLEMENTATION_STATUS.md: no row-level security yet, no CSP, no SSO
implementation, no MFA, no automated trace purge job, no CSRF token beyond SameSite cookies and
Next.js server action origin checks.
