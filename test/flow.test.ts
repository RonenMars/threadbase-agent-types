// packages/agent-types/test/flow.test.ts
import { describe, expect, it } from 'vitest';
import type { FlowAction, FlowDefinition, FlowLabel, FlowStep, StepKind } from '../src/flow';

describe('FlowDefinition', () => {
  it('accepts a flow of agent steps and checking steps', () => {
    const flow: FlowDefinition = {
      name: 'build-feature',
      steps: [
        { id: 'spec', role: 'spec-writer' },
        { id: 'dev', role: 'developer' },
        { id: 'review', role: 'reviewer', onReject: { backTo: 'dev', max: 2 } },
        { id: 'tests', role: 'tester', onReject: { backTo: 'dev', max: 2 } },
      ],
    };
    expect(flow.steps.map((s) => s.id)).toEqual(['spec', 'dev', 'review', 'tests']);
  });

  it('accepts a version, a description, labels, instructions and a decision', () => {
    const flow: FlowDefinition = {
      name: 'build-feature',
      version: 1,
      description: 'Spec, build, review and test a feature.',
      steps: [
        { id: 'spec', role: 'spec-writer', label: { en: 'Spec', he: 'מפרט' }, instructions: 'Write acceptance criteria first.' },
        { id: 'dev', kind: 'agent', role: 'developer', label: 'Build' },
        {
          id: 'review',
          kind: 'check',
          role: 'reviewer',
          onReject: { backTo: 'dev', max: 2 },
          onLimit: {
            question: 'The reviewer still rejects it. What now?',
            options: [
              { label: 'Accept anyway', action: 'continue-skip-decisions' },
              { label: 'Retry on a stronger model', action: 'retry-stronger' },
              { label: 'Stop', action: 'stop' },
            ],
            timeout: '12 hours',
            onTimeout: 2,
          },
        },
        {
          id: 'sign-off',
          kind: 'decision',
          question: 'Release this answer?',
          options: [
            { label: 'Approve', action: 'continue' },
            { label: 'Request changes', action: 'retry' },
            { label: 'Stop', action: 'stop' },
          ],
          timeout: '12 hours',
          onTimeout: 0,
        },
      ],
    };
    expect(flow.steps).toHaveLength(4);
  });

  it('names the three step kinds and the five actions', () => {
    const kinds: StepKind[] = ['agent', 'check', 'decision'];
    const actions: FlowAction[] = ['continue', 'continue-skip-decisions', 'retry', 'retry-stronger', 'stop'];
    expect(kinds).toHaveLength(3);
    expect(actions).toHaveLength(5);
  });

  it('rejects a kind, an action and a label shape the format does not define', () => {
    // @ts-expect-error — 'review' is the engine's word, not a definition kind.
    const kind: StepKind = 'review';
    // @ts-expect-error — an option cannot name a step to return to.
    const action: FlowAction = 'back-to-dev';
    // @ts-expect-error — a label is one string, or one string per language.
    const label: FlowLabel = { en: 1 };
    // @ts-expect-error — a role's settings stay in the roles file.
    const step: FlowStep = { id: 'dev', role: 'developer', tools: ['Bash'] };
    expect([kind, action, label, step]).toHaveLength(4);
  });
});
