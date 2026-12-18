// packages/agent-types/src/index.ts

export { STAGES } from './stage';
export type { Stage } from './stage';

export type {
  ProgressEvent,
  ProgressEventType,
  AgentOutputPayload,
  GateOpenPayload,
  GateClosedPayload,
  FlowRef,
  StepRef,
  RunEnding,
} from './progress';

export type {
  FlowDefinition,
  FlowStep,
  FlowDecision,
  FlowOption,
  FlowAction,
  FlowLabel,
  StepKind,
} from './flow';

export type {
  ConversationTurn,
  UserInputSignal,
  RerunChoice,
  GateAnswerSignal,
} from './signal';

export type { SessionStageAddendum } from './session';

export { validateFlowDefinition } from './validate';
export type { FlowFault, FlowFaultCode, ValidateFlowOptions } from './validate';
