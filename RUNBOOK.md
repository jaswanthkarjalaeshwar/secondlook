# Runbook

## Start, stop, reset

| Task | How |
|---|---|
| Start locally | `pnpm dev` |
| Reset local data | Stop the server, `pnpm db:reset`, start again |
| Production build | `pnpm build && pnpm start` with `DATABASE_URL` set |
| Create an organization | `pnpm org:create "Example Ltd" "Alex Doe" alex@example.com` prints a one-time link for its administrator |
| Add people | People and roles, "Invite someone". Copy the link and send it to them |
| Someone forgot their password | People and roles, open the person, create a password link |
| The only administrator is locked out | `SECONDLOOK_PASSWORD='...' pnpm user:set-password user@example.com` |
| Add new shipped scenarios to an organization | `pnpm scenarios:install example-ltd` |
| Remove expired data now | `pnpm retention:purge` |

The scripts open the database themselves. With the embedded database, stop the server first.

## Production checklist

- `NODE_ENV=production`. This turns off demo sign-in and the demo seed.
- `DATABASE_URL` points at PostgreSQL 14 or later. Do not run production on the embedded database.
- With more than one instance: set `DB_MIGRATE_ON_BOOT=0` and apply `./drizzle` as a release step.
- `DEEPSEEK_API_KEY` set if live AI is wanted; otherwise the product runs in scripted mode and
  says so.
- HTTPS termination in front of the app. Forward `X-Forwarded-For` so sign-in rate limits key on
  the client address.
- `APP_URL` is the public address. Invitation and password links start with it.
- Create the first organization with `pnpm org:create`. There is no public sign-up by design. The
  shipped scenarios are published with a note that nobody in the organization has reviewed them; have
  someone who knows each field read them.
- Decide who removes expired data. By default the server process does it every six hours. With
  several instances, or a platform that stops idle processes, set `RETENTION_JOB=0` and run
  `pnpm retention:purge` from a scheduler.

## Troubleshooting

**The app starts but every page is slow the first time.**
Expected in development: the embedded database migrates and seeds on first request (a few
seconds), and routes compile on demand.

**"database is locked" or the dev server fails to open `.data/pglite`.**
Two processes are using the embedded database. It is single-process. Stop the other one. The
end-to-end suite avoids this by using `.data/e2e` and its own build directory.

**The seed fails with "Seed scenario ... is invalid".**
A seed scenario does not pass validation. The error lists the findings. Run `pnpm test` to see
the same findings per scenario.

**Sign-in as a demo user does nothing.**
`NODE_ENV` is `production` or `DEMO_ACCESS=0`. That is the intended behaviour.

**A learner cannot see a scenario.**
Check, in order: the scenario has a published version and is not retired (Scenario Studio); the
learner's department vertical matches the scenario's, or they have that workspace as an
additional one (People and roles); their account is active.

**A manager cannot assign to a team.**
Their `dept_manager` grant is scoped to a department. The team must belong to it, and the
scenario's workspace must match that department.

**A team's results show as hidden.**
The team has fewer learners than the organization's minimum group size. This is the privacy
control working.

**The AI coworker gives authored, repetitive replies.**
Scripted mode: no `DEEPSEEK_API_KEY`, or `AI_PROVIDER=scripted`. The coworker panel and `/ops`
both say so.

**Coworker replies fail or are slow in live mode.**
Open `/ops`, filter Result to Failed, and read the error category:

| Category | Meaning | Action |
|---|---|---|
| `auth` | Key rejected | Check `DEEPSEEK_API_KEY` |
| `rate_limited` | Provider throttling | Reduce load or raise the provider limit; calls already retry with backoff |
| `timeout` | No response within `AI_REQUEST_TIMEOUT_MS` | Check provider status; raise the timeout if replies are legitimately long |
| `provider` | HTTP 4xx or 5xx | Check model name and provider status |
| `network` | Connection failure | Check egress |
| `invalid_response` | Empty or malformed output | Usually a model or prompt change; run `pnpm eval:prompts` |

Learners are not blocked by any of these: the coworker falls back to the authored reply and the
session continues. Scores are unaffected.

**A score looks wrong.**
Open the session's review, then the replay. Each criterion shows the step that satisfied it.
Compare with the scenario version's rubric in the Scenario Studio (version history). Scores are
deterministic: the same events and rubric always produce the same result. If the rubric is
wrong, publish a new version; completed attempts keep the version they were scored on.

**A replay does not match what the learner remembers.**
The replay is the event log. Check `run_events` for the run, ordered by `seq`.

**Cost shows "Unknown".**
The model in use has no price in the adapter's table. Set the `AI_PRICE_*` variables.

**No spans in Phoenix.**
Check `PHOENIX_COLLECTOR_ENDPOINT` (no trailing path), that Phoenix is reachable from the server,
and the server log for `otel_init_failed`.

## Routine operations

**Retention.** Set the periods under People and roles, Privacy and retention. A shorter period applies
to data that already exists. Each run that removed something is in the audit log as
`retention.purge` and in the server log as `retention_purge`.

**Delete a person's data on request.** People and roles, open the person, download their data if they
want it, then "Erase". Choose whether the account goes as well. It cannot be undone except from a
backup, so apply your own rule for backups too.

## Backups

Everything is in PostgreSQL. Back up the database. Scenario versions and run events are the
irreplaceable tables.
