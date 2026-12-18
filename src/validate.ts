// packages/agent-types/src/validate.ts
//
// Decides whether a flow definition is valid. The orchestrator and the
// streamer both call it, and a Temporal workflow bundle may load it, so this
// file imports nothing and uses no Node built-in.

/** The fault codes are a contract: callers match on them, so none is renamed. */
export type FlowFaultCode =
  | 'UNKNOWN_FIELD'
  | 'MISSING_FIELD'
  | 'INVALID_TYPE'
  | 'DUPLICATE_STEP_ID'
  | 'UNKNOWN_KIND'
  | 'UNKNOWN_ROLE'
  | 'INVALID_BACK_TO'
  | 'NO_AGENT_STEP_BEFORE'
  | 'LIMIT_EXCEEDED'
  | 'NOT_ALLOWED_WHEN_SUBMITTED'
  | 'UNKNOWN_ACTION'
  | 'INVALID_ON_TIMEOUT';

export interface FlowFault {
  /** Where the fault is, e.g. `steps[2].onReject.backTo`. Empty for the definition itself. */
  path: string;
  code: FlowFaultCode;
  message: string;
}

export interface ValidateFlowOptions {
  /** The role names the orchestrator has. */
  roles: readonly string[];
  /** True for a definition sent with a start request, which may not set a time limit. */
  submitted?: boolean;
}

const MAX_NAME = 64;
const MAX_VERSION = 32;
const MAX_LANGUAGES = 10;
const MAX_STEPS = 20;
const MAX_SEND_BACKS = 5;
const MAX_INSTRUCTIONS = 4000;
const MAX_ID = 40;
const MAX_LABEL = 80;
const MAX_DESCRIPTION = 500;
const MAX_QUESTION = 500;
const MAX_OPTION_LABEL = 40;
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 6;

const ACTIONS = ['continue', 'continue-skip-decisions', 'retry', 'retry-stronger', 'stop'];
const FLOW_FIELDS = ['name', 'version', 'description', 'steps'];
const DECISION_FIELDS = ['question', 'options', 'timeout', 'onTimeout'];
const STEP_FIELDS: Record<string, string[]> = {
  agent: ['id', 'kind', 'role', 'label', 'instructions'],
  check: ['id', 'kind', 'role', 'label', 'instructions', 'onReject', 'onLimit'],
  decision: ['id', 'kind', 'label', ...DECISION_FIELDS],
};
const KIND_NAMES: Record<string, string> = { agent: 'an agent step', check: 'a checking step', decision: 'a decision' };

type Obj = Record<string, unknown>;

const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Returns every fault in `definition`, in the order a reader meets them: the
 * definition's own fields first, then each step in turn. An empty list means
 * the definition is valid. Pure: same input, same faults, input untouched.
 */
export function validateFlowDefinition(definition: unknown, options: ValidateFlowOptions): FlowFault[] {
  const { roles, submitted = false } = options;
  const faults: FlowFault[] = [];
  const fault = (path: string, code: FlowFaultCode, message: string): void => {
    faults.push({ path, code, message });
  };

  const unknownFields = (obj: Obj, allowed: string[], path: string, owner: string): void => {
    for (const key of Object.keys(obj)) {
      if (!allowed.includes(key)) fault(path ? `${path}.${key}` : key, 'UNKNOWN_FIELD', `"${key}" is not a field of ${owner}.`);
    }
  };

  const text = (value: unknown, path: string, max: number, required: boolean): void => {
    if (value === undefined) {
      if (required) fault(path, 'MISSING_FIELD', `${path} is required.`);
    } else if (typeof value !== 'string') {
      fault(path, 'INVALID_TYPE', `${path} must be text.`);
    } else if (value === '' && required) {
      fault(path, 'MISSING_FIELD', `${path} is empty.`);
    } else if (value.length > max) {
      fault(path, 'LIMIT_EXCEEDED', `${path} is ${value.length} characters long; the limit is ${max}.`);
    }
  };

  const label = (value: unknown, path: string): void => {
    if (isObject(value)) {
      const count = Object.keys(value).length;
      if (count > MAX_LANGUAGES) fault(path, 'LIMIT_EXCEEDED', `${path} has ${count} languages; the limit is ${MAX_LANGUAGES}.`);
      for (const language of Object.keys(value)) text(value[language], `${path}.${language}`, MAX_LABEL, true);
    } else if (value !== undefined && typeof value !== 'string') {
      fault(path, 'INVALID_TYPE', `${path} must be text, or one text per language.`);
    } else {
      text(value, path, MAX_LABEL, false);
    }
  };

  /** A decision step, or a checking step's `onLimit`. `canRetry`: an agent step exists to send the work back to. */
  const decision = (d: Obj, path: string, required: boolean, canRetry: boolean): void => {
    text(d.question, `${path}.question`, MAX_QUESTION, required);

    const opts = d.options;
    if (opts === undefined) {
      if (required) fault(`${path}.options`, 'MISSING_FIELD', `${path}.options is required.`);
    } else if (!Array.isArray(opts)) {
      fault(`${path}.options`, 'INVALID_TYPE', `${path}.options must be a list.`);
    } else {
      if (opts.length < MIN_OPTIONS || opts.length > MAX_OPTIONS) {
        fault(`${path}.options`, 'LIMIT_EXCEEDED', `${path}.options has ${opts.length} options; it takes ${MIN_OPTIONS} to ${MAX_OPTIONS}.`);
      }
      opts.forEach((option: unknown, j: number) => {
        const p = `${path}.options[${j}]`;
        if (!isObject(option)) return fault(p, 'INVALID_TYPE', `${p} must be an option with a label and an action.`);
        unknownFields(option, ['label', 'action'], p, 'an option');
        text(option.label, `${p}.label`, MAX_OPTION_LABEL, true);
        if (option.action === undefined) {
          fault(`${p}.action`, 'MISSING_FIELD', `${p}.action is required.`);
        } else if (typeof option.action !== 'string' || !ACTIONS.includes(option.action)) {
          fault(`${p}.action`, 'UNKNOWN_ACTION', `${p}.action must be one of: ${ACTIONS.join(', ')}.`);
        } else if (!canRetry && (option.action === 'retry' || option.action === 'retry-stronger')) {
          fault(p, 'NO_AGENT_STEP_BEFORE', `${p} tries again, but no agent step comes before this decision.`);
        }
      });
    }

    if (d.timeout !== undefined) {
      if (submitted) {
        fault(`${path}.timeout`, 'NOT_ALLOWED_WHEN_SUBMITTED', `${path}.timeout cannot be set in a submitted definition.`);
      } else if (typeof d.timeout !== 'string' && typeof d.timeout !== 'number') {
        fault(`${path}.timeout`, 'INVALID_TYPE', `${path}.timeout must be a duration such as "12 hours", or a number of milliseconds.`);
      }
    }
    if (d.onTimeout !== undefined) {
      const index = d.onTimeout;
      if (submitted) {
        fault(`${path}.onTimeout`, 'NOT_ALLOWED_WHEN_SUBMITTED', `${path}.onTimeout cannot be set in a submitted definition.`);
      } else if (!Array.isArray(opts) || typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= opts.length) {
        fault(`${path}.onTimeout`, 'INVALID_ON_TIMEOUT', `${path}.onTimeout must be the index of an option stated in ${path}.options.`);
      }
    }
  };

  if (!isObject(definition)) {
    fault('', 'INVALID_TYPE', 'A flow definition must be an object.');
    return faults;
  }
  unknownFields(definition, FLOW_FIELDS, '', 'a flow definition');
  text(definition.name, 'name', MAX_NAME, true);
  if (typeof definition.name === 'string' && !/^[a-z0-9-]*$/.test(definition.name)) {
    fault('name', 'INVALID_TYPE', 'name may use only lowercase letters, digits and hyphens.');
  }
  if (typeof definition.version === 'string') {
    text(definition.version, 'version', MAX_VERSION, false);
  } else if (definition.version !== undefined && typeof definition.version !== 'number') {
    fault('version', 'INVALID_TYPE', 'version must be text or a number.');
  }
  text(definition.description, 'description', MAX_DESCRIPTION, false);

  const steps = definition.steps;
  if (steps === undefined || (Array.isArray(steps) && steps.length === 0)) {
    fault('steps', 'MISSING_FIELD', 'A flow needs at least one step.');
    return faults;
  }
  if (!Array.isArray(steps)) {
    fault('steps', 'INVALID_TYPE', 'steps must be a list.');
    return faults;
  }
  if (steps.length > MAX_STEPS) {
    fault('steps', 'LIMIT_EXCEEDED', `The flow has ${steps.length} steps; the limit is ${MAX_STEPS}.`);
  }

  const ids = new Set<string>();
  const agentIds = new Set<string>();
  steps.forEach((step: unknown, i: number) => {
    const p = `steps[${i}]`;
    if (!isObject(step)) return fault(p, 'INVALID_TYPE', `${p} must be a step.`);

    text(step.id, `${p}.id`, MAX_ID, true);
    const id = typeof step.id === 'string' && step.id !== '' ? step.id : undefined;
    if (id !== undefined) {
      if (ids.has(id)) fault(`${p}.id`, 'DUPLICATE_STEP_ID', `Another step already has the id "${id}".`);
      ids.add(id);
    }

    let kind: string;
    if (step.kind === undefined) {
      kind = 'onReject' in step ? 'check' : 'options' in step ? 'decision' : 'agent';
    } else if (typeof step.kind === 'string' && Object.keys(STEP_FIELDS).includes(step.kind)) {
      kind = step.kind;
    } else {
      label(step.label, `${p}.label`);
      return fault(`${p}.kind`, 'UNKNOWN_KIND', `${p}.kind must be one of: ${Object.keys(STEP_FIELDS).join(', ')}.`);
    }

    unknownFields(step, STEP_FIELDS[kind], p, KIND_NAMES[kind]);
    label(step.label, `${p}.label`);

    if (kind === 'decision') return decision(step, p, true, agentIds.size > 0);

    if (step.role === undefined) {
      fault(`${p}.role`, 'MISSING_FIELD', `${p}.role is required on ${KIND_NAMES[kind]}.`);
    } else if (typeof step.role !== 'string') {
      fault(`${p}.role`, 'INVALID_TYPE', `${p}.role must be the name of a role.`);
    } else if (!roles.includes(step.role)) {
      fault(`${p}.role`, 'UNKNOWN_ROLE', `The role "${step.role}" does not exist.`);
    }
    text(step.instructions, `${p}.instructions`, MAX_INSTRUCTIONS, false);

    if (kind === 'agent') {
      if (id !== undefined) agentIds.add(id);
      return;
    }

    const hasAgentBefore = agentIds.size > 0;
    if (!hasAgentBefore) fault(p, 'NO_AGENT_STEP_BEFORE', `${p} is a checking step, but no agent step comes before it.`);

    const onReject = step.onReject;
    if (onReject === undefined) {
      fault(`${p}.onReject`, 'MISSING_FIELD', `${p}.onReject is required on a checking step.`);
    } else if (!isObject(onReject)) {
      fault(`${p}.onReject`, 'INVALID_TYPE', `${p}.onReject must state backTo and max.`);
    } else {
      unknownFields(onReject, ['backTo', 'max'], `${p}.onReject`, 'onReject');
      const backTo = onReject.backTo;
      if (backTo === undefined) {
        fault(`${p}.onReject.backTo`, 'MISSING_FIELD', `${p}.onReject.backTo is required.`);
      } else if (typeof backTo !== 'string') {
        fault(`${p}.onReject.backTo`, 'INVALID_TYPE', `${p}.onReject.backTo must be the id of a step.`);
      } else if (hasAgentBefore && !agentIds.has(backTo)) {
        fault(`${p}.onReject.backTo`, 'INVALID_BACK_TO', `"${backTo}" is not an agent step that comes before ${p}.`);
      }
      const max = onReject.max;
      if (max === undefined) {
        fault(`${p}.onReject.max`, 'MISSING_FIELD', `${p}.onReject.max is required.`);
      } else if (typeof max !== 'number' || !Number.isInteger(max) || max < 0) {
        fault(`${p}.onReject.max`, 'INVALID_TYPE', `${p}.onReject.max must be a whole number, 0 or more.`);
      } else if (max > MAX_SEND_BACKS) {
        fault(`${p}.onReject.max`, 'LIMIT_EXCEEDED', `${p}.onReject.max is ${max}; the limit is ${MAX_SEND_BACKS}.`);
      }
    }

    const onLimit = step.onLimit;
    if (onLimit !== undefined) {
      if (!isObject(onLimit)) {
        fault(`${p}.onLimit`, 'INVALID_TYPE', `${p}.onLimit must be a decision.`);
      } else {
        unknownFields(onLimit, DECISION_FIELDS, `${p}.onLimit`, 'onLimit');
        // "Try again" here returns to backTo, so it needs no agent step of its own.
        decision(onLimit, `${p}.onLimit`, false, true);
      }
    }
  });

  return faults;
}
