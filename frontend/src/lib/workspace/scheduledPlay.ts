/**
 * A SCHEDULED RUN's Play (Agent World phase F). The session's alarm loads the board in a headless container at
 * `/create/<id>?play=scheduled&run=<runId>` (`api/src/infrastructure/relay/sessionContainerRunHost.ts`) and polls
 * `window.__BF_SCHEDULED_RUN__` until it holds `{ status: 'succeeded' | 'failed', detail? }`
 * (`api/session-container/server.mjs`) — any other status is ignored there, so this module only ever reports those two.
 *
 * The run goes through the ONE Play entry (`playSession`, `workspacePlay.ts`), then waits for the workforce to go idle.
 * The contract grants the run the owner's BOARD session only. A workforce that waits for an Accept is accepted ONLY through
 * the grant set the schedule's owner pre-approved when saving it (`loadApproval`, WC-G020): exactly that set, nothing wider;
 * a manifest that now asks for more fails with "needs re-approval", and with no approval the run is blocked (failed).
 *
 * Once Play has succeeded, the run fires the app's DUE SCHEDULE once (`runDue`: the runtime's manifest scheduler,
 * built with the cloud `ScheduleHost`, `lib/runTarget/cloudScheduleHost.ts`, whose cursors live on the session row)
 * and the report says what fired; a fire that failed, or cursors that could not be saved, fail the run. A Play that
 * did not succeed fires nothing: its report already says why.
 *
 * Every path reports exactly once — a thrown start, a run that is never published, a timeout shorter than the
 * container's ceiling — so the container never waits out its ceiling on a board that already knows the answer.
 */
import type { PlayOutcome, PlaySession } from './workspacePlay';
import { reportBackgroundFailure } from '../reportError';
import type { CloudScheduleDue } from '../runTarget/cloudScheduleHost';
import { reviewUnattended, type GrantApproval } from '@builderforce/agent-workforce/grant-approval';
import { foldDueWork, workforceRunReport } from '@builderforce/agent-workforce';

/** The global the session container polls (`api/session-container/server.mjs` RESULT_GLOBAL). */
export const SCHEDULED_RUN_GLOBAL = '__BF_SCHEDULED_RUN__';

export interface ScheduledRunReport {
  status: 'succeeded' | 'failed';
  detail: string;
}

/**
 * The board's own budget. The container's ceiling is `SCHEDULED_RUN_MAX_MS` (15 min,
 * `api/src/application/schedule/scheduledSessionRun.ts`), measured from before the page loads (up to 60 s) and polled
 * every 2 s, so the board gives up well before it and still gets its answer read.
 */
export const SCHEDULED_PLAY_TIMEOUT_MS = 13 * 60_000;

/** The detail the container keeps (`server.mjs` slices to 300). */
const DETAIL_MAX = 300;

/**
 * What this wake is for (WC-G023): the objects whose own schedule is due (`objects=a,b`), and whether the session-level run
 * is due too (`session=0` says it is not — the wake is for those objects only).
 */
export function scheduledScopeFrom(search: string): { objectIds: string[]; sessionDue: boolean } {
  const params = new URLSearchParams(search);
  const objectIds = (params.get('objects') ?? '').split(',').map((id) => id.trim()).filter(Boolean);
  return { objectIds, sessionDue: params.get('session') !== '0' };
}

/** What the run of the due objects, or of the session's agents, answers. */
export interface ScheduledObjectsOutcome {
  ran: number;
  failures: string[];
  /** Left out of a scheduled run on purpose, each with why. */
  skipped?: string[];
}

/** The scheduled run this page was opened for, or null when it was not opened by one. */
export function scheduledRunFrom(search: string): { runId: string } | null {
  const params = new URLSearchParams(search);
  const runId = params.get('run');
  return params.get('play') === 'scheduled' && runId ? { runId } : null;
}

/** Runs already claimed in this page — one board may mount more than one workspace, and React may mount twice. */
const claimed = new Set<string>();

/** True the first time a run id is claimed in this page. */
export function claimScheduledRun(runId: string): boolean {
  if (claimed.has(runId)) return false;
  claimed.add(runId);
  return true;
}

export interface ScheduledPlayDeps {
  /** `location.search` of the page. */
  search: string;
  /** Start Play — `playSession(projectId, startRun, options)` bound by the caller. */
  play: (options: { waitMs: number; acceptHeld: boolean }) => PlaySession<unknown>;
  /** Fire the app's due schedule once, after a Play that succeeded (`runCloudScheduleDue` in the app). */
  runDue?: () => Promise<CloudScheduleDue>;
  /**
   * The grant set the schedule's owner pre-approved (`creationSessionScheduleApi`), loaded only when the workforce waits for
   * review. Absent, or null: a pending review is a blocked run, as before. With one, the run accepts EXACTLY that set
   * (`reviewUnattended`) and fails with "needs re-approval" when the manifest now asks for more.
   */
  loadApproval?: () => Promise<GrantApproval | null>;
  /** Run the session's assigned agents, when the session itself is due, after Play. Absent: the wake runs none. */
  runAgents?: () => Promise<ScheduledObjectsOutcome>;
  /** Run the objects whose own schedule is due (WC-G023), after Play. Absent: the wake runs no objects. */
  runObjects?: (objectIds: string[]) => Promise<ScheduledObjectsOutcome>;
  /** Publish the answer (the window global in the app). */
  report: (report: ScheduledRunReport) => void;
  timeoutMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** What a finished workforce's assignments say about the run. */
function workforceReport(outcome: Extract<PlayOutcome, { launched: unknown }>): ScheduledRunReport {
  return workforceRunReport({ assignments: outcome.launched.workforce.assignments() });
}

/** Turn a Play outcome into the run's answer — waiting for the workforce when it is working. */
async function settle(outcome: PlayOutcome | undefined, loadApproval?: () => Promise<GrantApproval | null>): Promise<ScheduledRunReport> {
  if (!outcome) return { status: 'failed', detail: 'the run did not start: no run was published for the app' };
  switch (outcome.status) {
    case 'no-agents':
      return { status: 'succeeded', detail: 'the run started; the app declares no agents' };
    case 'no-model':
      return { status: 'failed', detail: 'the app declares agents but no ai resource for them to think with' };
    case 'declined':
      return { status: 'failed', detail: "the workforce's grants were declined, or it could not start after the accept" };
    case 'review': {
      const gate = outcome.launched.grants;
      // Without a pre-approval (or a gate to answer) nothing is accepted on a person's behalf.
      if (!loadApproval || !gate) return { status: 'failed', detail: "blocked: the workforce's grants need a person's review; a scheduled run does not accept them" };
      const review = await reviewUnattended(gate, await loadApproval());
      if (review.status === 'refused') return { status: 'failed', detail: review.detail };
      if (review.status === 'activation-failed') return { status: 'failed', detail: "the workforce's grants were declined, or it could not start after the accept" };
      await outcome.launched.workforce.idle();
      return workforceReport(outcome);
    }
    case 'active':
      await outcome.launched.workforce.idle();
      return workforceReport(outcome);
  }
}

/** Fold the due schedule's run into a Play that succeeded. */
async function withDueSchedule(played: ScheduledRunReport, runDue: () => Promise<CloudScheduleDue>): Promise<ScheduledRunReport> {
  let due: CloudScheduleDue;
  try {
    due = await runDue();
  } catch (error) {
    return { status: 'failed', detail: `${played.detail}; the schedule could not run: ${message(error)}` };
  }
  if (!due.scheduled) return played;
  if (due.failures.length > 0) {
    return { status: 'failed', detail: `${played.detail}; ${due.failures.length} of ${due.fired} scheduled fires failed: ${due.failures.join('; ')}` };
  }
  return { status: 'succeeded', detail: `${played.detail}; the schedule fired ${due.fired} due trigger${due.fired === 1 ? '' : 's'}` };
}

/** Fold work this wake is for (its due objects, the session's agents) into a Play that succeeded. */
async function withDueWork(played: ScheduledRunReport, noun: 'object' | 'agent', run: () => Promise<ScheduledObjectsOutcome>, asked?: number): Promise<ScheduledRunReport> {
  let outcome: ScheduledObjectsOutcome;
  try {
    outcome = await run();
  } catch (error) {
    return { status: 'failed', detail: `${played.detail}; the due ${noun}s could not run: ${message(error)}` };
  }
  const { ran, failures, skipped } = outcome;
  return foldDueWork(played, { ran, total: asked ?? ran + failures.length, failures, skipped, noun, verb: 'ran', always: asked !== undefined });
}

/**
 * Run the scheduled Play the page was opened for and report it once. A page not opened by a scheduled run is a no-op
 * (resolves null, reports nothing). Never rejects: every failure is reported.
 */
export async function runScheduledPlay(deps: ScheduledPlayDeps): Promise<ScheduledRunReport | null> {
  const run = scheduledRunFrom(deps.search);
  if (!run) return null;
  const timeoutMs = deps.timeoutMs ?? SCHEDULED_PLAY_TIMEOUT_MS;
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));

  let reported: ScheduledRunReport | null = null;
  const report = (next: ScheduledRunReport): ScheduledRunReport => {
    if (reported) return reported;
    reported = { status: next.status, detail: next.detail.slice(0, DETAIL_MAX) };
    try {
      deps.report(reported);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      void reportBackgroundFailure({ message: `[scheduled-run] could not report: ${reason}`, level: 'warning' });
    }
    return reported;
  };

  let session: PlaySession<unknown> | null = null;
  let timer: unknown;
  const timedOut = new Promise<ScheduledRunReport>((resolve) => {
    timer = setTimer(() => {
      session?.cancel();
      resolve({ status: 'failed', detail: `the run did not finish within ${Math.round(timeoutMs / 1000)}s` });
    }, timeoutMs);
  });

  const played = (async (): Promise<ScheduledRunReport> => {
    // A run already up in this page is played as it is (`acceptHeld`); the start is then a no-op.
    session = deps.play({ waitMs: timeoutMs, acceptHeld: true });
    const { started, played: outcome } = session;
    const result = await outcome;
    if (!result) {
      // A start that throws cancels the request (`playSession`), so nothing was played: say the start's reason.
      const failure = await started.then(() => null, (error: unknown) => message(error));
      if (failure) return { status: 'failed', detail: `the run could not start: ${failure}` };
    }
    const report = await settle(result, deps.loadApproval);
    if (report.status !== 'succeeded') return report;
    const scope = scheduledScopeFrom(deps.search);
    // A wake for objects only (`session=0`) does not fire the app's due schedule; the session-level wake does.
    const afterSchedule = deps.runDue && scope.sessionDue ? await withDueSchedule(report, deps.runDue) : report;
    const { runAgents, runObjects } = deps;
    const afterAgents = afterSchedule.status === 'succeeded' && runAgents && scope.sessionDue
      ? await withDueWork(afterSchedule, 'agent', runAgents)
      : afterSchedule;
    return afterAgents.status === 'succeeded' && runObjects && scope.objectIds.length > 0
      ? withDueWork(afterAgents, 'object', () => runObjects(scope.objectIds), scope.objectIds.length)
      : afterAgents;
  })().catch((error: unknown): ScheduledRunReport => ({ status: 'failed', detail: `the run failed: ${message(error)}` }));

  try {
    return report(await Promise.race([played, timedOut]));
  } finally {
    clearTimer(timer);
  }
}
