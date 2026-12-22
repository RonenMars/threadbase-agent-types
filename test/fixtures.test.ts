// packages/agent-types/test/fixtures.test.ts
import { describe, expect, it } from 'vitest';
import type { ProgressEvent } from '../src/progress';
import run from '../fixtures/build-feature-run.json';

describe('fixtures/build-feature-run.json', () => {
  it('is one finished build-feature run, in order', () => {
    const events = run as ProgressEvent[];
    expect(new Set(events.map((e) => e.turnId)).size).toBe(1);
    expect(events.map((e) => e.seq)).toEqual([...events.map((e) => e.seq)].sort((a, b) => a - b));
    expect(events.every((e) => e.flow?.name === 'build-feature')).toBe(true);
    expect(events.filter(e => e.type === 'gate_open')).toMatchObject([
      { step: { id: 'approve-spec' } },
      { step: { id: 'dev', attempt: 1 }, payload: { intent: 'question', options: ['SQLite', 'Stop the run'] } },
    ]);
    expect(events[events.length - 1]).toMatchObject({ type: 'agent_output', ending: 'finished' });
  });
});
