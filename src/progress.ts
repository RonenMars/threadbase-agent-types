// packages/agent-types/src/progress.ts
import type { FlowLabel, StepKind } from './flow';
import type { Stage } from './stage';

/**
 * The event kinds the worker may emit to tb-streamer over the webhook.
 *
 * - stage_transition: the workflow has moved to a new stage. Carries `stage`,
 *   and `reworkAttempt` when `stage === 'rework'`.
 * - agent_output: an agent (worker / reviewer / sign-off) has produced an
 *   output block to surface to the UI as a chat message. Carries an
 *   `AgentOutputPayload` in `payload`.
 * - terminal_failure: the turn has failed and will not produce more output.
 *   Carries a free-form reason in `payload`.
 * - gate_open: the turn is waiting for a human answer. Carries a
 *   `GateOpenPayload`; the answer comes back as a `gateAnswer` signal.
 * - gate_closed: that gate was answered or timed out. Carries a
 *   `GateClosedPayload`. The turn still ends with `agent_output` at `done`
 *   or with `terminal_failure`.
 */
export type ProgressEventType =
  | 'stage_transition'
  | 'agent_output'
  | 'terminal_failure'
  | 'gate_open'
  | 'gate_closed';

/** The flow a run follows, as its events name it. */
export interface FlowRef {
  name: string;
  version?: string | number;
}

/** The step an event belongs to. */
export interface StepRef {
  id: string;
  /** The step's label, or its id when the flow gives none. */
  label: FlowLabel;
  kind: StepKind;
  /** 1-based position of the step in the flow. */
  position: number;
  /** 1-based count of the times this step has run in this run. */
  attempt: number;
  /** The role that runs the step. A decision step has none. */
  role?: string;
}

export type RunEnding = 'finished' | 'stopped' | 'failed';

/**
 * The envelope worker activities POST to tb-streamer's webhook receiver.
 *
 * Identity:
 * - `sessionId` routes the event to the right WebSocket connection.
 * - `turnId` groups events that belong to the same user turn.
 * - `eventId` is the dedupe key. MUST be generated in workflow code via
 *   `workflow.uuid4()` so it survives Temporal replay — see spec §7.6.
 * - `seq` is monotonic within a turn for stable ordering.
 *
 * Wire compatibility:
 * - `stage` is typed as `Stage` here (the package owns the enum), but the
 *   webhook receiver accepts it as `string` for additive compatibility, so
 *   the server can ship a new stage value without the client needing a
 *   coordinated release.
 */
export interface ProgressEvent {
  sessionId: string;
  turnId: string;
  eventId: string;
  seq: number;
  type: ProgressEventType;
  stage?: Stage;
  reworkAttempt?: number;
  timestamp: number;
  /** The flow the run follows. Absent on events from a pre-1.2.0 worker. */
  flow?: FlowRef;
  /** The step the event belongs to. Absent on events from a pre-1.2.0 worker. */
  step?: StepRef;
  /** How the run ended. Set on the run's last event only. */
  ending?: RunEnding;
  payload?: Record<string, unknown>;
}

/**
 * Payload of an `agent_output` event. Stored in `ProgressEvent.payload`.
 *
 * - `content` is the body of the chat block the UI will render.
 * - `partial` is reserved for a future streaming-token mode; in milestone B
 *   blocks are always complete on emission, so this is always undefined.
 * - `reviewerOverruled` is set on the FINAL agent_output when the rework
 *   cap was hit and the answer is being delivered without reviewer approval.
 *   See spec §7.4.
 */
export interface AgentOutputPayload {
  content: string;
  partial?: boolean;
  reviewerOverruled?: boolean;
}

/**
 * Payload of a `gate_open` event. Stored in `ProgressEvent.payload`.
 *
 * - `gateId` is unique per gate opening; a reworked turn asks again under a
 *   new id, and an answer naming an old one is dropped.
 * - `options` are the button labels; the answer names one by its index.
 */
export interface GateOpenPayload {
  gateId: string;
  prompt: string;
  detail?: string;
  options: string[];
  /** `decision`: a flow's decision or "what now?". `question`: an agent asked. Absent means `decision`. */
  intent?: 'decision' | 'question';
  /** Indexes into `options` whose answer can carry a note. */
  noteOptions?: number[];
}

/**
 * Payload of a `gate_closed` event. Stored in `ProgressEvent.payload`.
 *
 * - `optionIndex` is the option taken: the answer, or the gate's timeout
 *   default when `timedOut` is true. A typed answer to a question uses -1.
 */
export interface GateClosedPayload {
  gateId: string;
  optionIndex: number;
  timedOut: boolean;
}
