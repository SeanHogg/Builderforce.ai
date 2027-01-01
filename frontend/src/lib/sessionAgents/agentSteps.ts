/** Describe, Save, Run, Watch, Validate: where an agent's work stands, and the ONE thing to press next. Pure. */
import type { RunVerdict, SessionAgentRun, SessionAgentRunCheck } from '@/lib/sessionAgentsApi';
import { isOpenRun } from './runSteps';

export const AGENT_STEPS = ['describe', 'save', 'run', 'watch', 'validate'] as const;
export type AgentStep = (typeof AGENT_STEPS)[number];

/** What the next-step button does. The panel has one sentence for each. */
export const NEXT_ACTIONS = [
  'describe', 'save', 'saving', 'openApp', 'startApp', 'run', 'runAgain', 'startingApp', 'starting',
  'watch', 'working', 'seeResult', 'checking', 'check', 'addCriteria',
] as const;
export type NextAction = (typeof NEXT_ACTIONS)[number];

/** Nothing to press: the button says what is going on. */
export const BUSY_ACTIONS: ReadonlySet<NextAction> = new Set<NextAction>(['saving', 'startingApp', 'starting', 'working', 'checking']);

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
  /** This tab is still at the run: once it has finished, its check is on the way. */
  hosted: boolean;
  /** The session's app: none yet, there but not running, or running. */
  app: 'none' | 'stopped' | 'running';
}

/** The run was made from what is saved now. */
function isCurrent(run: SessionAgentRun, savedAt: string | null): boolean {
  return !savedAt || !run.startedAt || Date.parse(run.startedAt) >= Date.parse(savedAt);
}

/** Where the work stands. */
export function stepAt(facts: AgentFacts): AgentStep {
  const { run } = facts;
  if (facts.starting) return 'run';
  if (run && isOpenRun(run)) return 'watch';
  if (!facts.hasInstructions) return 'describe';
  if (!facts.saved) return 'save';
  return run && isCurrent(run, facts.savedAt) ? 'validate' : 'run';
}

function startAction({ app, run }: AgentFacts): NextAction {
  if (app === 'none') return 'openApp';
  if (app === 'stopped') return 'startApp';
  return run ? 'runAgain' : 'run';
}

/** The one thing to press next, with `shown` on screen. */
export function nextAction(facts: AgentFacts, shown: AgentStep): NextAction {
  const { run } = facts;
  if (facts.saving) return 'saving';
  if (facts.starting) return facts.starting === 'app' ? 'startingApp' : 'starting';
  const step = stepAt(facts);
  if (step === 'watch') {
    if (run!.status === 'unresponsive') return startAction(facts);
    return shown === 'watch' ? 'working' : 'watch';
  }
  if (step !== 'validate') return step === 'run' ? startAction(facts) : step;
  if (shown !== 'validate') return 'seeResult';
  if (facts.hosted && !run!.review) return 'checking';
  // Stopped or failed: working again comes before checking what there is.
  if (!run!.review && run!.status !== 'succeeded') return startAction(facts);
  if (run!.checks.length === 0) return 'addCriteria';
  if (!run!.review) return 'check';
  return run!.review.problem === 'reviewer_unavailable' ? 'check' : startAction(facts);
}

/** What may be shown: nothing reads as passed without evidence behind it. */
export const shownVerdict = ({ verdict, evidence }: Pick<SessionAgentRunCheck, 'verdict' | 'evidence'>): RunVerdict =>
  (verdict === 'passed' && evidence.length === 0 ? 'not_checked' : verdict);
