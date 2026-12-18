// packages/agent-types/src/flow.ts

/**
 * The three kinds of step a flow can hold. An agent step runs a role; a
 * checking step runs a role that approves or rejects the latest work and can
 * send it back; a decision step asks a person.
 */
export type StepKind = 'agent' | 'check' | 'decision';

/** A label shown to a person: one string, or one string per language code. */
export type FlowLabel = string | { [language: string]: string };

/**
 * What choosing an option does. `retry` and `retry-stronger` send the work
 * back, and are the two actions whose answer can carry a note.
 */
export type FlowAction = 'continue' | 'continue-skip-decisions' | 'retry' | 'retry-stronger' | 'stop';

export interface FlowOption {
  label: string;
  action: FlowAction;
}

/**
 * A question put to a person. On a decision step it is the step itself; as a
 * checking step's `onLimit` it replaces the defaults of the "what now?"
 * decision that opens once the send-back limit is used up.
 */
export interface FlowDecision {
  question?: string;
  options?: FlowOption[];
  /** How long to wait for an answer, e.g. `'12 hours'`, or milliseconds. */
  timeout?: string | number;
  /** Index into `options` taken when the timeout passes unanswered. */
  onTimeout?: number;
}

/**
 * One step of a flow. `kind` may be left out: a step with `onReject` is a
 * checking step, a step with `options` is a decision, any other is an agent
 * step. A role's own settings (model, tools, permissions) are never here.
 */
export interface FlowStep extends FlowDecision {
  id: string;
  kind?: StepKind;
  /** The role that runs the step. Required on an agent or checking step. */
  role?: string;
  label?: FlowLabel;
  /** Plain text for this step, given to the role beside its own instructions. */
  instructions?: string;
  /** Checking step: the earlier agent step a reject returns to, and how often. */
  onReject?: { backTo: string; max: number };
  /** Checking step: replaces the default "what now?" decision. */
  onLimit?: FlowDecision;
}

export interface FlowDefinition {
  name: string;
  version?: string | number;
  description?: string;
  steps: FlowStep[];
}
