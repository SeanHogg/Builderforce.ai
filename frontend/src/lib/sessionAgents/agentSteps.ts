/** Describe, Save, Run, Watch, Validate: where an agent's work stands, and the ONE thing to press next. Pure. */
import type { RunVerdict, SessionAgentRun, SessionAgentRunCheck } from '@/lib/sessionAgentsApi';
import { isOpenRun } from './runSteps';

export const AGENT_STEPS = ['describe', 'save', 'run', 'watch', 'validate'] as const;
export type AgentStep = (typeof AGENT_STEPS)[number];

/** What the next-step button does. The panel has one sentence for each. */
export const NEXT_ACTIONS = [
  'describe', 'save', 'saving', 'openApp', 'cannotRun', 'startApp', 'run', 'runAgain', 'startingApp', 'starting',
  'watch', 'working', 'seeResult', 'checking', 'answer', 'check', 'addCriteria', 'saveResult', 'savingResult',
] as const;
export type NextAction = (typeof NEXT_ACTIONS)[number];

/** Nothing to press: the button says what is going on. */
export const BUSY_ACTIONS: ReadonlySet<NextAction> = new Set<NextAction>(['saving', 'startingApp', 'starting', 'working', 'checking', 'savingResult']);
/** These take the right to run agents here, which is more than the right to change them. */
export const RUN_ACTIONS: ReadonlySet<NextAction> = new Set<NextAction>(['startApp', 'run', 'runAgain', 'check', 'saveResult']);

export interface AgentFacts {
  hasInstructions: boolean;
  /** Assigned, with nothing unsaved. */
  saved: boolean;
  saving: boolean;
  /** When the assignment was last saved. */
  savedAt: string | null;
  /** Its newest run. */
  run: SessionAgentRun | null;
  /** A start in progress. */
  starting: 'app' | 'run' | null;
  /** The last start failed, and nothing ran since: the run before it says nothing about now. */
  startFailed?: boolean;
  /** This tab is still at the run: once it has finished, its check is on the way. */
  hosted: boolean;
  /** How the run ended could not be stored, or is being tried again. */
  unsaved?: 'failed' | 'saving' | null;
  /** Changes of this run that wait for a person's answer. Null: not known, so no verdict counts yet. */
  waiting?: number | null;
  /** The run changed the board after its result was checked: an answer came later. */
  changedSinceCheck?: boolean;
  /** The session's app: none yet, of a kind that can never run an agent, there but not running, or running. */
  app: 'none' | 'noPreview' | 'stopped' | 'running';
}

/** The run was made from what is saved now. */
function isCurrent(run: SessionAgentRun, savedAt: string | null): boolean {
  return !savedAt || !run.startedAt || Date.parse(run.startedAt) >= Date.parse(savedAt);
}

/** The newest thing that happened is a start that failed. A run that works all the same is what matters then. */
const didNotStart = ({ startFailed, run, hasInstructions, saved }: AgentFacts) =>
  startFailed === true && run?.status !== 'running' && hasInstructions && saved;

/** Where the work stands. */
export function stepAt(facts: AgentFacts): AgentStep {
  const { run } = facts;
  if (facts.starting) return 'run';
  if (facts.unsaved) return 'validate';
  if (didNotStart(facts)) return 'run';
  if (run && isOpenRun(run)) return 'watch';
  if (!facts.hasInstructions) return 'describe';
  if (!facts.saved) return 'save';
  return run && isCurrent(run, facts.savedAt) ? 'validate' : 'run';
}

function startAction({ app, run }: AgentFacts): NextAction {
  if (app === 'none') return 'openApp';
  if (app === 'noPreview') return 'cannotRun';
  if (app === 'stopped') return 'startApp';
  return run ? 'runAgain' : 'run';
}

/** The one thing to press next, with `shown` on screen. */
export function nextAction(facts: AgentFacts, shown: AgentStep): NextAction {
  const { run } = facts;
  if (facts.saving) return 'saving';
  if (facts.starting) return facts.starting === 'app' ? 'startingApp' : 'starting';
  // Running again gives the result up, so it is offered only to who looks for it.
  if (facts.unsaved) return facts.unsaved === 'saving' ? 'savingResult' : shown === 'run' ? startAction(facts) : 'saveResult';
  const step = stepAt(facts);
  if (step === 'watch') {
    if (run!.status === 'unresponsive') return startAction(facts);
    return shown === 'watch' ? 'working' : 'watch';
  }
  if (step !== 'validate') return step === 'run' ? startAction(facts) : step;
  if (shown !== 'validate') return 'seeResult';
  if (facts.hosted && !run!.review) return 'checking';
  if (facts.waiting) return 'answer';
  // Stopped or failed: working again comes before checking what there is.
  if (!run!.review && run!.status !== 'succeeded') return startAction(facts);
  if (run!.checks.length === 0) return 'addCriteria';
  if (!run!.review || facts.changedSinceCheck) return 'check';
  return run!.review.problem === 'reviewer_unavailable' ? 'check' : startAction(facts);
}

/** How the saved work is going, in the panel's head. The panel has one word for each. */
export const WORK_STATUSES = [
  'starting', 'notStarted', 'running', 'unresponsive', 'unsaved', 'checking', 'waiting', 'validated', 'rejected', 'unvalidated', 'failed', 'cancelled',
] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];

/** Null: nothing of what is saved now has run, so what matters is whether it is saved. */
export function workStatus(facts: AgentFacts): WorkStatus | null {
  const { run } = facts;
  if (facts.starting) return 'starting';
  if (facts.unsaved) return 'unsaved';
  if (didNotStart(facts)) return 'notStarted';
  if (run?.status === 'running' || run?.status === 'unresponsive') return run.status;
  if (!run || !facts.saved || !isCurrent(run, facts.savedAt)) return null;
  if (facts.hosted && !run.review) return 'checking';
  if (run.status === 'failed' || run.status === 'cancelled') return run.status;
  // Judged before a person answered, the verdict says nothing about the work.
  if (facts.waiting) return 'waiting';
  if (facts.waiting === null || !run.review || facts.changedSinceCheck) return 'unvalidated';
  const verdicts = run.checks.map(shownVerdict);
  if (verdicts.includes('failed')) return 'rejected';
  return verdicts.length > 0 && verdicts.every((verdict) => verdict === 'passed') ? 'validated' : 'unvalidated';
}

/** What may be shown: nothing reads as passed without evidence behind it. */
export const shownVerdict = ({ verdict, evidence }: Pick<SessionAgentRunCheck, 'verdict' | 'evidence'>): RunVerdict =>
  (verdict === 'passed' && evidence.length === 0 ? 'not_checked' : verdict);
