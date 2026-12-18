// packages/agent-types/test/validate.test.ts
import { describe, expect, it } from 'vitest';
import { validateFlowDefinition } from '../src/validate';
import type { FlowFault, FlowFaultCode } from '../src/validate';

const ROLES = ['spec-writer', 'developer', 'reviewer', 'tester'];

const validate = (definition: unknown, submitted = false): FlowFault[] =>
  validateFlowDefinition(definition, submitted ? { roles: ROLES, submitted } : { roles: ROLES });

/** Path and code of each fault, in the order returned. */
const found = (definition: unknown, submitted = false): Array<[string, FlowFaultCode]> =>
  validate(definition, submitted).map((f) => [f.path, f.code]);

const buildFeature = () => ({
  name: 'build-feature',
  steps: [
    { id: 'spec', role: 'spec-writer' },
    { id: 'dev', role: 'developer' },
    { id: 'review', role: 'reviewer', onReject: { backTo: 'dev', max: 2 } },
    { id: 'tests', role: 'tester', onReject: { backTo: 'dev', max: 2 } },
  ] as Array<Record<string, unknown>>,
});

const signOff = () => ({
  id: 'sign-off',
  question: 'Release this answer?',
  options: [
    { label: 'Approve', action: 'continue' },
    { label: 'Request changes', action: 'retry' },
    { label: 'Stop', action: 'stop' },
  ] as Array<Record<string, unknown>>,
});

const withSignOff = (extra: Record<string, unknown> = {}) => {
  const flow = buildFeature();
  flow.steps.push({ ...signOff(), ...extra });
  return flow;
};

describe('validateFlowDefinition: valid definitions', () => {
  it('accepts build-feature as the acceptance examples write it', () => {
    expect(validate(buildFeature())).toEqual([]);
  });

  it('accepts fix-website as the acceptance examples write it', () => {
    const flow = {
      name: 'fix-website',
      steps: [
        {
          id: 'spec',
          role: 'spec-writer',
          instructions:
            'Read the existing site first. Write a spec for the requested change only, and list what has to stay as it is.',
        },
        { id: 'fix', role: 'developer' },
        { id: 'review', role: 'reviewer', onReject: { backTo: 'fix', max: 2 } },
        { id: 'tests', role: 'tester', onReject: { backTo: 'fix', max: 2 } },
      ],
    };
    expect(validate(flow)).toEqual([]);
  });

  it('accepts every field the format defines', () => {
    const flow = {
      name: 'build-feature',
      version: 1,
      description: 'Spec, build, review and test a feature.',
      steps: [
        { id: 'spec', kind: 'agent', role: 'spec-writer', label: { en: 'Spec', he: 'מפרט' }, instructions: 'Write acceptance criteria first.' },
        { id: 'dev', role: 'developer', label: 'Build' },
        {
          id: 'review',
          kind: 'check',
          role: 'reviewer',
          instructions: 'Check the diff against the spec.',
          onReject: { backTo: 'dev', max: 0 },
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
        { ...signOff(), kind: 'decision', label: 'Sign-off', timeout: 43200000, onTimeout: 0 },
      ],
    };
    expect(validate(flow)).toEqual([]);
  });

  it('accepts an onLimit that changes only the question or the time limit', () => {
    const flow = buildFeature();
    flow.steps[2].onLimit = { question: 'Still rejected. What now?', timeout: '1 hour' };
    expect(validate(flow)).toEqual([]);
  });

  it('accepts a decision before any agent step when no option tries again', () => {
    const flow = buildFeature();
    flow.steps.unshift({
      id: 'go',
      question: 'Start?',
      options: [
        { label: 'Go', action: 'continue' },
        { label: 'Stop', action: 'stop' },
      ],
    });
    expect(validate(flow)).toEqual([]);
  });
});

describe('validateFlowDefinition: faults', () => {
  it('names a role the list does not have (AE5)', () => {
    const flow = buildFeature();
    flow.steps[1].role = 'designer';
    expect(found(flow)).toEqual([['steps[1].role', 'UNKNOWN_ROLE']]);
  });

  it('names a field the format does not define, on a step and on the definition (AE5)', () => {
    const flow = buildFeature();
    flow.steps[1].tools = ['Bash'];
    expect(found(flow)).toEqual([['steps[1].tools', 'UNKNOWN_FIELD']]);
    expect(found({ ...buildFeature(), model: 'strong' })).toEqual([['model', 'UNKNOWN_FIELD']]);
  });

  it('names a field that belongs to another kind of step', () => {
    const flow = withSignOff({ role: 'reviewer' });
    flow.steps[1].question = 'Why?';
    flow.steps[2].onReject = { backTo: 'dev', max: 2, model: 'strong' };
    flow.steps[3].onLimit = { question: 'What now?', role: 'reviewer' };
    flow.steps[4].options = [...signOff().options.slice(0, 2), { label: 'Stop', action: 'stop', step: 'dev' }];
    expect(found(flow)).toEqual([
      ['steps[1].question', 'UNKNOWN_FIELD'],
      ['steps[2].onReject.model', 'UNKNOWN_FIELD'],
      ['steps[3].onLimit.role', 'UNKNOWN_FIELD'],
      ['steps[4].role', 'UNKNOWN_FIELD'],
      ['steps[4].options[2].step', 'UNKNOWN_FIELD'],
    ]);
  });

  it('rejects a first step that is a checking step (AE28)', () => {
    const flow = { name: 'f', steps: [{ id: 'review', role: 'reviewer', onReject: { backTo: 'dev', max: 2 } }, { id: 'dev', role: 'developer' }] };
    expect(found(flow)).toEqual([['steps[0]', 'NO_AGENT_STEP_BEFORE']]);
  });

  it('rejects a backTo that names a checking step (AE28)', () => {
    const flow = buildFeature();
    flow.steps[3].onReject = { backTo: 'review', max: 2 };
    expect(found(flow)).toEqual([['steps[3].onReject.backTo', 'INVALID_BACK_TO']]);
  });

  it('rejects a backTo that names a later step, itself or no step (AE28)', () => {
    const later = {
      name: 'f',
      steps: [
        { id: 'spec', role: 'spec-writer' },
        { id: 'review', role: 'reviewer', onReject: { backTo: 'dev', max: 2 } },
        { id: 'dev', role: 'developer' },
      ],
    };
    expect(found(later)).toEqual([['steps[1].onReject.backTo', 'INVALID_BACK_TO']]);
    for (const backTo of ['review', 'nowhere']) {
      const flow = buildFeature();
      flow.steps[2].onReject = { backTo, max: 2 };
      expect(found(flow)).toEqual([['steps[2].onReject.backTo', 'INVALID_BACK_TO']]);
    }
  });

  it('rejects a decision that offers "try again" before any agent step (AE28)', () => {
    const flow = { name: 'f', steps: [signOff(), { id: 'dev', role: 'developer' }] };
    expect(found(flow)).toEqual([['steps[0].options[1]', 'NO_AGENT_STEP_BEFORE']]);
    flow.steps[0] = { ...signOff(), options: [signOff().options[0], { label: 'Stronger', action: 'retry-stronger' }] };
    expect(found(flow)).toEqual([['steps[0].options[1]', 'NO_AGENT_STEP_BEFORE']]);
  });

  it('rejects two steps with one id', () => {
    const flow = buildFeature();
    flow.steps[3].id = 'review';
    expect(found(flow)).toEqual([['steps[3].id', 'DUPLICATE_STEP_ID']]);
  });

  it('rejects a kind the engine does not run', () => {
    const flow = buildFeature();
    flow.steps[2].kind = 'review';
    expect(found(flow)).toEqual([['steps[2].kind', 'UNKNOWN_KIND']]);
  });

  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf'])(
    'rejects the kind "%s", a name every object has',
    (kind) => {
      const flow = buildFeature();
      flow.steps[2].kind = kind;
      expect(found(flow)).toEqual([['steps[2].kind', 'UNKNOWN_KIND']]);
    },
  );

  it('rejects an action the engine does not have', () => {
    const flow = withSignOff();
    (flow.steps[4].options as Array<Record<string, unknown>>)[1].action = 'back-to-dev';
    expect(found(flow)).toEqual([['steps[4].options[1].action', 'UNKNOWN_ACTION']]);
  });

  it('returns every fault, in step order', () => {
    const flow = buildFeature();
    flow.steps[0].role = 'designer';
    flow.steps[1].tools = ['Bash'];
    flow.steps[2].onReject = { backTo: 'dev', max: 6 };
    expect(found(flow)).toEqual([
      ['steps[0].role', 'UNKNOWN_ROLE'],
      ['steps[1].tools', 'UNKNOWN_FIELD'],
      ['steps[2].onReject.max', 'LIMIT_EXCEEDED'],
    ]);
  });

  it('gives each fault a path, a code and a plain-text message', () => {
    const flow = buildFeature();
    flow.steps[1].role = 'designer';
    const [fault] = validate(flow);
    expect(Object.keys(fault).sort()).toEqual(['code', 'message', 'path']);
    expect(fault.message).toContain('designer');
  });
});

describe('validateFlowDefinition: limits', () => {
  const steps = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, role: 'developer' }));

  it('caps the step count at 20, and still checks the steps past the cap', () => {
    expect(validate({ name: 'f', steps: steps(20) })).toEqual([]);
    expect(found({ name: 'f', steps: steps(21) })).toEqual([['steps', 'LIMIT_EXCEEDED']]);
    const flow = { name: 'f', steps: steps(21) };
    flow.steps[20].role = 'designer';
    expect(found(flow)).toEqual([
      ['steps', 'LIMIT_EXCEEDED'],
      ['steps[20].role', 'UNKNOWN_ROLE'],
    ]);
  });

  it('caps the send-backs of a checking step at 5', () => {
    const flow = buildFeature();
    flow.steps[2].onReject = { backTo: 'dev', max: 5 };
    expect(validate(flow)).toEqual([]);
    flow.steps[2].onReject = { backTo: 'dev', max: 6 };
    expect(found(flow)).toEqual([['steps[2].onReject.max', 'LIMIT_EXCEEDED']]);
  });

  it('caps the instructions of a step at 4,000 characters', () => {
    const flow = buildFeature();
    flow.steps[0].instructions = 'x'.repeat(4000);
    expect(validate(flow)).toEqual([]);
    flow.steps[0].instructions = 'x'.repeat(4001);
    expect(found(flow)).toEqual([['steps[0].instructions', 'LIMIT_EXCEEDED']]);
  });

  it.each([
    ['name', 64, (f: ReturnType<typeof withSignOff>, s: string) => (f.name = s)],
    ['version', 32, (f: ReturnType<typeof withSignOff>, s: string) => Object.assign(f, { version: s })],
    ['description', 500, (f: ReturnType<typeof withSignOff>, s: string) => Object.assign(f, { description: s })],
    ['steps[0].id', 40, (f: ReturnType<typeof withSignOff>, s: string) => (f.steps[0].id = s)],
    ['steps[0].label', 80, (f: ReturnType<typeof withSignOff>, s: string) => (f.steps[0].label = s)],
    ['steps[0].label.he', 80, (f: ReturnType<typeof withSignOff>, s: string) => (f.steps[0].label = { en: 'Spec', he: s })],
    ['steps[4].question', 500, (f: ReturnType<typeof withSignOff>, s: string) => (f.steps[4].question = s)],
    ['steps[4].options[0].label', 40, (f: ReturnType<typeof withSignOff>, s: string) => ((f.steps[4].options as Array<Record<string, unknown>>)[0].label = s)],
  ] as const)('caps %s at %i characters', (path, max, set) => {
    const ok = withSignOff();
    set(ok, 'x'.repeat(max));
    expect(validate(ok)).toEqual([]);
    const over = withSignOff();
    set(over, 'x'.repeat(max + 1));
    expect(found(over)).toEqual([[path, 'LIMIT_EXCEEDED']]);
  });

  it('takes a name of lowercase letters, digits and hyphens only', () => {
    for (const name of ['build-feature', 'v2', 'fix-website-3']) expect(validate({ ...buildFeature(), name })).toEqual([]);
    for (const name of ['Build-Feature', 'build feature', 'build_feature', 'בנייה']) {
      expect(found({ ...buildFeature(), name })).toEqual([['name', 'INVALID_TYPE']]);
    }
  });

  it('caps a label at 10 languages', () => {
    const languages = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`l${i}`, 'Spec']));
    const flow = buildFeature();
    flow.steps[0].label = languages(10);
    expect(validate(flow)).toEqual([]);
    flow.steps[0].label = languages(11);
    expect(found(flow)).toEqual([['steps[0].label', 'LIMIT_EXCEEDED']]);
  });

  it('wants 2 to 6 options on a decision', () => {
    const option = { label: 'Go', action: 'continue' };
    for (const n of [2, 6]) expect(validate(withSignOff({ options: Array(n).fill(option) }))).toEqual([]);
    for (const n of [0, 1, 7]) {
      expect(found(withSignOff({ options: Array(n).fill(option) }))).toEqual([['steps[4].options', 'LIMIT_EXCEEDED']]);
    }
  });
});

describe('validateFlowDefinition: submitted definitions', () => {
  it('rejects a time limit and a timeout option, on a decision and on onLimit', () => {
    const flow = withSignOff({ timeout: '12 hours', onTimeout: 0 });
    flow.steps[2].onLimit = { timeout: '1 hour' };
    expect(validate(flow)).toEqual([]);
    expect(found(flow, true)).toEqual([
      ['steps[2].onLimit.timeout', 'NOT_ALLOWED_WHEN_SUBMITTED'],
      ['steps[4].timeout', 'NOT_ALLOWED_WHEN_SUBMITTED'],
      ['steps[4].onTimeout', 'NOT_ALLOWED_WHEN_SUBMITTED'],
    ]);
  });

  it('accepts step instructions and decisions that state no limit', () => {
    const flow = withSignOff();
    flow.steps[0].instructions = 'Write acceptance criteria first.';
    expect(validate(flow, true)).toEqual([]);
  });
});

describe('validateFlowDefinition: missing fields and wrong types', () => {
  it('wants a name and at least one step', () => {
    expect(found({})).toEqual([
      ['name', 'MISSING_FIELD'],
      ['steps', 'MISSING_FIELD'],
    ]);
    expect(found({ name: '', steps: [] })).toEqual([
      ['name', 'MISSING_FIELD'],
      ['steps', 'MISSING_FIELD'],
    ]);
  });

  it('wants an id on every step and a role on an agent or checking step', () => {
    const flow = buildFeature();
    delete flow.steps[0].id;
    delete flow.steps[1].role;
    delete flow.steps[2].role;
    expect(found(flow)).toEqual([
      ['steps[0].id', 'MISSING_FIELD'],
      ['steps[1].role', 'MISSING_FIELD'],
      ['steps[2].role', 'MISSING_FIELD'],
    ]);
  });

  it('wants onReject with backTo and max on a checking step', () => {
    const flow = buildFeature();
    flow.steps[2] = { id: 'review', kind: 'check', role: 'reviewer' };
    flow.steps[3].onReject = {};
    expect(found(flow)).toEqual([
      ['steps[2].onReject', 'MISSING_FIELD'],
      ['steps[3].onReject.backTo', 'MISSING_FIELD'],
      ['steps[3].onReject.max', 'MISSING_FIELD'],
    ]);
  });

  it('wants a question and options on a decision, and a label and an action on an option', () => {
    const flow = buildFeature();
    flow.steps.push({ id: 'ask', kind: 'decision' }, { id: 'ask-2', question: 'Go?', options: [{}, { label: 'Stop', action: 'stop' }] });
    expect(found(flow)).toEqual([
      ['steps[4].question', 'MISSING_FIELD'],
      ['steps[4].options', 'MISSING_FIELD'],
      ['steps[5].options[0].label', 'MISSING_FIELD'],
      ['steps[5].options[0].action', 'MISSING_FIELD'],
    ]);
  });

  it.each([['a string'], [null], [undefined], [42], [[]]])('rejects %j as a definition', (definition) => {
    expect(found(definition)).toEqual([['', 'INVALID_TYPE']]);
  });

  it('rejects a field of the wrong type', () => {
    const flow = withSignOff({ timeout: true });
    Object.assign(flow, { name: 7, version: {}, description: [] });
    flow.steps[0].role = 3;
    flow.steps[0].label = 5;
    flow.steps[1].label = { en: 1 };
    flow.steps[1].instructions = {};
    flow.steps[2].onReject = { backTo: 4, max: '2' };
    flow.steps[2].onLimit = 'ask';
    flow.steps[3].onReject = 'dev';
    flow.steps.push('not a step' as unknown as Record<string, unknown>);
    expect(found(flow)).toEqual([
      ['name', 'INVALID_TYPE'],
      ['version', 'INVALID_TYPE'],
      ['description', 'INVALID_TYPE'],
      ['steps[0].label', 'INVALID_TYPE'],
      ['steps[0].role', 'INVALID_TYPE'],
      ['steps[1].label.en', 'INVALID_TYPE'],
      ['steps[1].instructions', 'INVALID_TYPE'],
      ['steps[2].onReject.backTo', 'INVALID_TYPE'],
      ['steps[2].onReject.max', 'INVALID_TYPE'],
      ['steps[2].onLimit', 'INVALID_TYPE'],
      ['steps[3].onReject', 'INVALID_TYPE'],
      ['steps[4].timeout', 'INVALID_TYPE'],
      ['steps[5]', 'INVALID_TYPE'],
    ]);
    expect(found({ name: 'f', steps: 'dev' })).toEqual([['steps', 'INVALID_TYPE']]);
    expect(found(withSignOff({ options: 'Approve' }))).toEqual([['steps[4].options', 'INVALID_TYPE']]);
  });

  it('rejects a send-back limit that is negative or not whole', () => {
    for (const max of [-1, 1.5]) {
      const flow = buildFeature();
      flow.steps[2].onReject = { backTo: 'dev', max };
      expect(found(flow)).toEqual([['steps[2].onReject.max', 'INVALID_TYPE']]);
    }
  });

  it('rejects an onTimeout that is not the index of a stated option', () => {
    for (const onTimeout of [3, -1, 1.5, 'Stop']) {
      expect(found(withSignOff({ onTimeout }))).toEqual([['steps[4].onTimeout', 'INVALID_ON_TIMEOUT']]);
    }
    const flow = buildFeature();
    flow.steps[2].onLimit = { timeout: '1 hour', onTimeout: 0 };
    expect(found(flow)).toEqual([['steps[2].onLimit.onTimeout', 'INVALID_ON_TIMEOUT']]);
  });
});

describe('validateFlowDefinition: purity', () => {
  it('returns the same faults for the same input and leaves the input as it was', () => {
    const flow = buildFeature();
    flow.steps[1].tools = ['Bash'];
    const before = JSON.stringify(flow);
    expect(validate(flow)).toEqual(validate(flow));
    expect(JSON.stringify(flow)).toBe(before);
  });
});
