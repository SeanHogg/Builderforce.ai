/**
 * ONE RUN OF AN AGENT IN A SESSION — its record, as data, and everything derived from it.
 *
 * Stored in the kernel's `runs` table, whose rows are a tree ("a step is a run with a parent"): no table of its own.
 *   session_agent          the run
 *   session_agent_step     something that happened in it (a canvas call the server ran, a step or evidence the host reported)
 *   session_agent_check    one acceptance criterion, copied when the run starts so a later edit cannot change what was judged
 *   session_agent_control  a person's message to the running agent
 *
 * TWO RULES ARE ENFORCED HERE, on every read as well as every write:
 *   - a criterion is `passed` only when the check names evidence, and every piece belongs to this run and can prove something
 *     (`isEvidence`). Anything less is `not_checked`;
 *   - a run that stopped reporting is `unresponsive`, never still working.
 */
import type { AcceptanceCriterion, SessionAgentAccess } from '../sessionAgentAccess';

export const RUN_KIND = 'session_agent';
export const STEP_KIND = 'session_agent_step';
export const CHECK_KIND = 'session_agent_check';
export const CONTROL_KIND = 'session_agent_control';

export type RunRowStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
export type RunOutcome = 'succeeded' | 'failed';
export const FINISHED_STATUSES: readonly RunRowStatus[] = ['succeeded', 'failed', 'cancelled'];

/** A run with no report for this long has lost its runtime (the tab closed, the container stopped). */
export const RUN_SILENT_AFTER_MS = 5 * 60_000;
/** Steps kept per run: how many the host may report (its own types only), and the total at which the server stops adding its own. */
export const HOST_STEPS_MAX = 500;
export const RUN_STEPS_MAX = 1_000;
/** The newest steps one read of a run returns: every step a run can hold, the host's reports past the total and a review's read-backs included. */
export const RUN_STEPS_READ_MAX = 2 * RUN_STEPS_MAX;
const STEP_TEXT_MAX = 4_000;

/** What the host may report. `note` is the agent talking and `step` what it is doing; neither proves anything. */
export const HOST_STEP_TYPES = ['note', 'step', 'evidence', 'check'] as const;
/** `canvas` and `object` are written by the server only: a canvas call it ran, and an object it read back after the run. */
export const STEP_TYPES = [...HOST_STEP_TYPES, 'canvas', 'object'] as const;
export type StepType = (typeof STEP_TYPES)[number];

/** A step as stored in `runs.input`. */
export interface StepInput {
  /** The reporter's own id for it: reporting it twice stores it once. */
  eventId: string;
  type: StepType;
  title: string;
  detail: string | null;
  tool: string | null;
  objectIds: string[];
  /** For `canvas`: whether the board was changed. */
  wrote?: boolean;
}

export interface RunInput {
  sessionId: string;
  agentRef: string;
  agentKind: string;
  agentName: string | null;
  runtimeId: string;
  projectId: number | null;
  instructions: string;
  /** The model the assignment asked for; what actually ran is reported when the run finishes. */
  model: string | null;
  access: SessionAgentAccess;
  startedBy: string;
}

export interface RunOutput {
  summary?: string;
  /** Every model that worked on the run, as the host reported it. */
  models?: string[];
  /** `at` is when the review read the board: of two that overlap, the one that read it later stands. */
  review?: { at: string; model: string | null; problem: string | null };
}
export type ReviewedOutput = RunOutput & Required<Pick<RunOutput, 'review'>>;

export interface CheckInput { criterionId: string; text: string }
export interface CheckOutput { evidence?: number[]; reason?: string }
export interface ControlInput { message: string; sentBy: string }

/** A `runs` row, as this feature reads it. */
export interface RunRow<I = unknown, O = unknown> {
  id: number;
  kind: string;
  parentRunId: number | null;
  status: string;
  startedAt: Date | null;
  finishedAt: Date | null;
  updatedAt: Date;
  error: string | null;
  input: I;
  output: O | null;
}
export type SessionRunRow = RunRow<RunInput, RunOutput>;
/** A run as a list reads it: without the two large parts of its input, which no list shows. */
export type SessionRunSummaryRow = RunRow<Omit<RunInput, 'instructions' | 'access'>, RunOutput>;

export type Verdict = 'passed' | 'failed' | 'not_checked';

export interface RunStepView extends Omit<StepInput, 'eventId'> {
  id: number;
  at: string;
  ok: boolean;
  /** `server`: the API did or read this itself. `host`: the runtime reported it. */
  source: 'server' | 'host';
  /** Whether a check may name it as proof. */
  evidence: boolean;
}

export interface RunCheckView extends CheckInput {
  verdict: Verdict;
  reason: string | null;
  evidence: number[];
}

export interface SessionAgentRunView {
  id: number;
  sessionId: string;
  agentRef: string;
  agentName: string | null;
  status: 'running' | 'unresponsive' | 'succeeded' | 'failed' | 'cancelled';
  startedBy: string;
  startedAt: string | null;
  finishedAt: string | null;
  summary: string | null;
  error: string | null;
  models: string[];
  review: RunOutput['review'] | null;
  checks: RunCheckView[];
  /** Changes the agent asked for in this run that nobody has answered yet. While there are any, its checks are not final. */
  waiting: number;
}
export interface SessionAgentRunDetail extends SessionAgentRunView {
  steps: RunStepView[];
}

const clip = (text: string, max = STEP_TEXT_MAX): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** A step bounded for storage, whoever reported it. */
export function boundedStep(step: Partial<StepInput> & Pick<StepInput, 'eventId' | 'type' | 'title'>): StepInput {
  return {
    eventId: step.eventId, type: step.type, title: clip(step.title, 240), detail: step.detail ? clip(step.detail) : null,
    tool: step.tool ?? null, objectIds: (step.objectIds ?? []).slice(0, 50), ...(step.wrote === undefined ? {} : { wrote: step.wrote }),
  };
}

export function checkInputs(acceptance: readonly AcceptanceCriterion[]): CheckInput[] {
  return acceptance.map(({ id, text }) => ({ criterionId: id, text }));
}

const stepOf = (row: RunRow): StepInput => row.input as StepInput;

/** Whether a step can prove something: a canvas change that happened, an object read back, or evidence the host gathered. Never talk. */
export function isEvidence(row: RunRow): boolean {
  if (row.kind !== STEP_KIND || row.status !== 'succeeded') return false;
  const step = stepOf(row);
  return step.type === 'object' || step.type === 'evidence' || step.type === 'check' || (step.type === 'canvas' && step.wrote === true);
}

/** What a reviewer reads: everything that can prove a criterion, and a check that did not hold, which can only disprove one. */
export const isReviewable = (row: RunRow): boolean => isEvidence(row) || (row.kind === STEP_KIND && stepOf(row).type === 'check');

/**
 * The steps one review may judge on. An object is judged as that review read it back (`readBack`: the event ids it wrote); an
 * earlier read-back shows the object as it was then, so it is neither shown nor citeable.
 */
export const stepsForReview = (children: readonly RunRow[], readBack: ReadonlySet<string>): RunRow[] =>
  children.filter((row) => row.kind === STEP_KIND && (stepOf(row).type !== 'object' || readBack.has(stepOf(row).eventId)));

/** The ids of `children` that may back a `passed`. */
export const evidenceIdsOf = (children: readonly RunRow[]): ReadonlySet<number> => new Set(children.filter(isEvidence).map((row) => row.id));

/** THE verdict rule: `passed` needs at least one piece of evidence, and nothing but evidence of this run. */
export function verdictOf(claimed: Verdict, evidence: readonly number[], citeable: ReadonlySet<number>): Verdict {
  if (claimed !== 'passed') return claimed;
  return evidence.length > 0 && evidence.every((id) => citeable.has(id)) ? 'passed' : 'not_checked';
}

const CLAIMED: Readonly<Record<string, Verdict>> = { succeeded: 'passed', failed: 'failed' };
/** How a verdict is stored on its `runs` row. */
export const CHECK_STATUS: Readonly<Record<Verdict, RunRowStatus>> = { passed: 'succeeded', failed: 'failed', not_checked: 'queued' };

export function isSilent(run: Pick<RunRow, 'status' | 'updatedAt'>, now: Date): boolean {
  return run.status === 'running' && now.getTime() - run.updatedAt.getTime() > RUN_SILENT_AFTER_MS;
}

/** The run as the panel reads it. `children` may hold any of its rows; its checks and their evidence are read from them. `waiting` is its unanswered changes. */
export function toRunView(run: SessionRunSummaryRow, children: readonly RunRow[], now: Date, waiting: number): SessionAgentRunView {
  const own = children.filter((row) => row.parentRunId === run.id);
  const citeable = evidenceIdsOf(own);
  return {
    id: run.id,
    sessionId: run.input.sessionId,
    agentRef: run.input.agentRef,
    agentName: run.input.agentName,
    status: isSilent(run, now) ? 'unresponsive' : run.status as SessionAgentRunView['status'],
    startedBy: run.input.startedBy,
    startedAt: run.startedAt?.toISOString() ?? null,
    finishedAt: run.finishedAt?.toISOString() ?? null,
    summary: run.output?.summary ?? null,
    error: run.error,
    models: run.output?.models ?? [],
    review: run.output?.review ?? null,
    checks: own.filter((row) => row.kind === CHECK_KIND).map((row) => {
      const input = row.input as CheckInput;
      const output = (row.output ?? {}) as CheckOutput;
      const evidence = output.evidence ?? [];
      return { criterionId: input.criterionId, text: input.text, verdict: verdictOf(CLAIMED[row.status] ?? 'not_checked', evidence, citeable), reason: output.reason ?? null, evidence };
    }),
    waiting,
  };
}

export function toRunDetail(run: SessionRunRow, children: readonly RunRow[], now: Date, waiting: number): SessionAgentRunDetail {
  return {
    ...toRunView(run, children, now, waiting),
    steps: children.filter((row) => row.parentRunId === run.id && row.kind === STEP_KIND).map((row) => {
      const { eventId: _eventId, ...step } = stepOf(row);
      return {
        ...step, id: row.id, at: (row.startedAt ?? row.updatedAt).toISOString(), ok: row.status === 'succeeded',
        source: (HOST_STEP_TYPES as readonly string[]).includes(step.type) ? 'host' as const : 'server' as const,
        evidence: isEvidence(row),
      };
    }),
  };
}
