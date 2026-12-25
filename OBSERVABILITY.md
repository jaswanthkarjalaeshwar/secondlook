# Observability

## What is recorded

Every operation writes a span through `src/server/obs/trace.ts`. A run has one `trace_id`
(`runs.trace_id`), so everything that happened in a session can be read together.

| Span kind | Written by | Examples |
|---|---|---|
| `session` | `sim/service.startRun` | `run.start` |
| `state` | `sim/service.dispatch` | `command.view`, `command.act`, `command.decide` |
| `llm` | `ai/gateway.streamChat` | `coworker.completion`, `coaching.completion` |
| `evaluation` | `sim/service.dispatch` | `assessment.evaluate` |
| `memory` | `memory/learner` | `memory.write` |

Each `llm` span records: organization, run and scenario ids, agent, provider, model, prompt
version, start time, duration, input, output and cache tokens, estimated cost and its state,
retry count, status and error category.

## Two sinks

1. **`trace_spans` in the application database.** Always on. Powers the AI operations console
   (`/ops`) and the per-session trace view (`/ops/trace/:id`). Scoped by organization.
2. **OpenTelemetry to Arize Phoenix.** On when `PHOENIX_COLLECTOR_ENDPOINT` is set. Spans are
   exported over OTLP/HTTP to `<endpoint>/v1/traces` with OpenInference attribute names
   (`openinference.span.kind`, `llm.model_name`, `llm.token_count.prompt`, `session.id`, and so
   on), so they appear in Phoenix as LLM, chain and evaluator spans grouped by session.

To run Phoenix locally:

```bash
pip install arize-phoenix && phoenix serve      # or the arizephoenix/phoenix container
# then in .env.local
PHOENIX_COLLECTOR_ENDPOINT=http://localhost:6006
```

## Redaction

Traces hold metadata, never content. `redactAttrs` replaces the value of any attribute whose key
ends in `rationale`, `message`, `prompt`, `completion`, `content`, `text`, `password`, `secret`,
`token` or `api_key`. Call sites pass counts and identifiers only. Learner messages and model
output are stored in `chat_messages`, which is tenant-scoped application data shown only in the
learner's own session and review, not in the operations console.

## Cost

Cost is computed in the gateway from the provider's reported token counts and a price table.

- `estimated`: tokens and a price were both available. DeepSeek prices differ by peak and
  off-peak hours and public holidays are not modelled, so this is an estimate by construction.
- `unknown`: the provider reported no usage, or no price is configured for the model. The console
  shows "Unknown". It never shows a guessed number.
- `none`: no model was called (scripted replies, state and evaluation spans).

Override prices with `AI_PRICE_INPUT_PER_MTOK`, `AI_PRICE_CACHED_INPUT_PER_MTOK` and
`AI_PRICE_OUTPUT_PER_MTOK`.

## The AI operations console

`/ops`, for users with `aiops.view`. Filters: time range, agent, model, simulation, result.
Shows call volume, failure rate, average and 95th percentile latency, tokens, estimated cost,
calls and cost per day, breakdown by provider and model, operations by kind, evaluation and
memory counts, error categories, and the 60 most recent operations with links to their traces.

## Logs

Structured JSON lines on stdout: `{ level, msg, at, ...fields }`. Errors in route handlers and
actions log `msg` values such as `command_failed`, `chat_failed`, `action_failed`,
`llm_call_failed`, `span_write_failed`. Join a log line to a trace with `traceId`. No learner
content is logged.

## Retention

`organizations.settings.traceRetentionDays` (People and roles, Privacy and retention) states how
long spans are kept. The server removes older ones every six hours and logs `retention_purge` with
the counts, or `retention_purge_failed`. `RETENTION_JOB=0` turns that off for installations that run
`pnpm retention:purge` from their own scheduler.

## Failure behaviour

Writing a span never fails a request: errors are caught and logged. If the OpenTelemetry
exporter cannot initialize, export is disabled for the process and the database sink continues.
