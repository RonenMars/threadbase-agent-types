# @threadbase-sh/agent-types

Shared wire types for Threadbase multi-agent runs, and the validator for flow definitions.

These types live on the boundary between three programs:

- **tb-multi-agent** — the Temporal worker that runs the flows and the AI-agent activities.
- **tb-streamer** — the Temporal client that owns the WebSocket connection to the app and writes JSONL.
- **tb-mobile** — the app that shows a run and answers its questions.

All three consume this package so the wire shapes (flow definitions, progress events, signal payloads, session addendum, final-answer flags) stay in sync.

## Runtime exports

The package has no runtime dependencies and two runtime exports:

- `STAGES` — the frozen list of stage names.
- `validateFlowDefinition(definition, { roles, submitted })` — returns every fault in a flow definition, each with a `path`, a `code` and a `message`; an empty list means the definition is valid. It imports nothing and uses no Node built-in, so it also runs inside a Temporal workflow bundle.

Everything else is type-only.

## Fixtures

`fixtures/` ships recorded runs that the streamer and the app replay in their tests.
See [`fixtures/README.md`](fixtures/README.md).

## How consumers depend on this

Each consumer depends on the published npm package by semver range:

```jsonc
"@threadbase-sh/agent-types": "^1.2.0"
```

semantic-release publishes from `main` on a `feat:` or `fix:` commit title.
After each release, the release job starts `notify-consumers.yml`, which sends an `agent-types-released` dispatch to the three consumer repositories.

## Local development

```bash
npm install
npm test       # type-checks src and test, then vitest
npm run build  # tsc → dist/
npm run typecheck
```
