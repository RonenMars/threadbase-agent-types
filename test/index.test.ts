// packages/agent-types/test/index.test.ts
import { describe, expect, it } from 'vitest';
import * as api from '../src/index';

describe('public surface', () => {
  it('re-exports STAGES at runtime', () => {
    expect(api.STAGES).toBeDefined();
    expect(api.STAGES).toContain('processing');
  });

  it('exports the expected runtime value keys (and nothing else)', () => {
    // Types are erased at runtime; STAGES and the flow validator are the
    // only runtime exports. This guards against accidentally exporting a
    // runtime helper that wasn't part of the spec.
    expect(Object.keys(api).sort()).toEqual(['STAGES', 'validateFlowDefinition']);
  });
});

// Compile-time check that every documented type is re-exported.
// If any name is missing or renamed, this file won't typecheck.
import type {
  Stage,
  ProgressEvent,
  ProgressEventType,
  AgentOutputPayload,
  ConversationTurn,
  UserInputSignal,
  RerunChoice,
  SessionStageAddendum,
  GateOpenPayload,
  GateClosedPayload,
  GateAnswerSignal,
  FlowDefinition,
  FlowStep,
  FlowDecision,
  FlowOption,
  FlowAction,
  FlowLabel,
  StepKind,
  FlowRef,
  StepRef,
  RunEnding,
  FlowFault,
  FlowFaultCode,
  ValidateFlowOptions,
} from '../src/index';

describe('type re-exports', () => {
  it('is reachable through the package entry point', () => {
    // We only need to USE the types for the compile check to bite. The runtime
    // assertion below is incidental.
    const stage: Stage = 'processing';
    const eventType: ProgressEventType = 'agent_output';
    const ev: ProgressEvent = {
      sessionId: 's', turnId: 't', eventId: 'e', seq: 0,
      type: 'stage_transition', timestamp: 0,
    };
    const out: AgentOutputPayload = { content: 'x' };
    const turn: ConversationTurn = { role: 'user', content: 'x' };
    const rerun: RerunChoice = { choice: 'start', runId: 't0' };
    const sig: UserInputSignal = { turnId: 't', prompt: '', conversationHistory: [], rerun };
    const add: SessionStageAddendum = {};
    const open: GateOpenPayload = { gateId: 'g', prompt: 'p', options: [] };
    const closed: GateClosedPayload = { gateId: 'g', optionIndex: 0, timedOut: false };
    const answer: GateAnswerSignal = { gateId: 'g', optionIndex: 0 };

    const kind: StepKind = 'agent';
    const action: FlowAction = 'retry';
    const label: FlowLabel = { en: 'Build' };
    const option: FlowOption = { label: 'Stop', action: 'stop' };
    const decision: FlowDecision = { question: 'q', options: [option] };
    const step: FlowStep = { id: 'dev', role: 'developer' };
    const flow: FlowDefinition = { name: 'f', steps: [step] };
    const flowRef: FlowRef = { name: 'f' };
    const stepRef: StepRef = { id: 'dev', label, kind, position: 1, attempt: 1 };
    const ending: RunEnding = 'finished';

    expect({ stage, eventType, ev, out, turn, sig, add, open, closed, answer }).toBeDefined();
    const code: FlowFaultCode = 'UNKNOWN_ROLE';
    const fault: FlowFault = { path: 'steps[0].role', code, message: 'm' };
    const opts: ValidateFlowOptions = { roles: ['developer'], submitted: true };

    expect({ kind, action, decision, flow, flowRef, stepRef, ending }).toBeDefined();
    expect(api.validateFlowDefinition(flow, opts)).toEqual([]);
    expect(fault.code).toBe(code);
  });
});
