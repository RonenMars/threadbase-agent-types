# Fixtures

Recorded runs that ship with the package, so every consumer replays the same events in its tests.

Import one by its path:

```ts
import run from '@threadbase-sh/agent-types/fixtures/build-feature-run.json';
```

The orchestrator records these files from a real run (`scripts/record-run.ts` in `threadbase-multi-agent-orchestration`).
Do not edit one by hand: record it again.
