/**
 * AN AGENT'S RUN IN A SESSION — start it, record what it reports, stop or steer it, finish it, validate it.
 *
 * The agent runs in the project's WebContainer, in the browser of the person who started it. The API cannot start that runtime
 * and never says it did: `start` needs the id of one that is up, and answers `runtime_unavailable` without it. What the API owns
 * is the record, the brief, the intake of what the runtime reports, and the verdict.
 *
 * The caller has proved the board role. `userId` is checked here only for reporting: a run is reported by the person whose
 * browser hosts it and nobody else, so a colleague cannot write evidence into it.
 */
import { RUN_SILENT_AFTER_MS, CHECK_STATUS, CHECK_KIND, FINISHED_STATUSES, HOST_STEP_TYPES, HOST_STEPS_MAX, STEP_KIND,
  boundedStep, checkInputs, stepsForReview, toRunDetail, toRunView,
  type CheckInput, type RunInput, type RunOutcome, type RunRow, type SessionAgentRunDetail, type SessionAgentRunView, type SessionRunRow, type StepInput } from './sessionAgentRunModel';
import type { SessionAgentRunStore } from './sessionAgentRunPorts';
import { briefOf, toolsWithin, type SessionAgentBrief } from './sessionAgentBrief';
import { reviewRun, type AskReviewer } from './reviewSessionAgentRun';
import { manifestAgentIdOf } from '@builderforce/agent-workforce/manifest-agent-ref';
import type { WorkforceOrg } from '@builderforce/agent-workforce/org';
import type { AgentAssignment } from '../../../agent/agentAssignmentModel';
import { parseSessionAgentAccess } from '../sessionAgentAccess';

const LIST_LIMIT = 20;
/** Objects read back for the reviewer, and how much of each. */
const REVIEWED_OBJECTS_MAX = 20;
const STOPPED_REPORTING = 'The runtime stopped reporting.';

export type RunRefusalCode =
  | 'not_found' | 'not_assigned' | 'access_unreadable' | 'no_instructions' | 'agent_not_declared' | 'runtime_unavailable' | 'already_running'
  | 'not_yours' | 'not_running' | 'still_running';
export interface RunRefusal { ok: false; code: RunRefusalCode; error: string }
export type RunResult<T> = ({ ok: true } & T) | RunRefusal;

const REASONS: Readonly<Record<RunRefusalCode, string>> = {
  not_found: 'Run not found',
  not_assigned: 'This agent is not assigned to the session',
  access_unreadable: 'What this agent may do here could not be read. Save its access again',
  no_instructions: 'Say what the agent should do before running it',
  agent_not_declared: 'The session\'s app no longer declares this agent',
  runtime_unavailable: 'The session\'s runtime is not started, so the agent cannot run yet',
  already_running: 'This agent is already running in the session',
  not_yours: 'Only the person whose browser runs the agent can report on this run',
  not_running: 'This run is over',
  still_running: 'The run has not finished',
};
const refuse = (code: RunRefusalCode): RunRefusal => ({ ok: false, code, error: REASONS[code] });

export interface SessionRef { tenantId: number; sessionId: string; /** The session's registry object, which its runs hang off. */ objectId: string }

export interface SessionAgentRunDeps {
  store: SessionAgentRunStore;
  /** The session's assignment for one agent, read fresh. */
  assignment(ref: SessionRef, agentRef: string): Promise<AgentAssignment | null>;
  org(ref: SessionRef): Promise<WorkforceOrg | null>;
  projectId(ref: SessionRef): Promise<number | null>;
  reviewer(ref: SessionRef, userId: string, projectId: number | null): AskReviewer;
  now(): Date;
}

/** What the host reports happened. */
export interface ReportedEvent {
  eventId: string;
  type: (typeof HOST_STEP_TYPES)[number];
  title: string;
  detail?: string;
  tool?: string;
  objectIds?: string[];
  ok?: boolean;
}

export interface PendingControl { id: number; message: string }

export class SessionAgentRuns {
  constructor(private readonly deps: SessionAgentRunDeps) {}

  /** The run, when it belongs to this session. */
  private async runOf(ref: SessionRef, runId: number): Promise<SessionRunRow | null> {
    const run = await this.deps.store.find(ref.tenantId, runId);
    return run && run.input.sessionId === ref.sessionId ? run : null;
  }

  async start(ref: SessionRef, input: { agentRef: string; userId: string; runtimeId?: string }): Promise<RunResult<{ run: SessionAgentRunView; brief: SessionAgentBrief }>> {
    const { store, now } = this.deps;
    const assignment = await this.deps.assignment(ref, input.agentRef);
    if (!assignment) return refuse('not_assigned');
    const access = parseSessionAgentAccess(assignment.session?.access);
    if (!access) return refuse('access_unreadable');
    const instructions = assignment.session?.taskTemplate?.trim();
    if (!instructions) return refuse('no_instructions');

    let granted: readonly string[] | undefined;
    const manifestId = manifestAgentIdOf(assignment.agentRef);
    if (manifestId !== null) {
      granted = (await this.deps.org(ref))?.agents.find((agent) => agent.id === manifestId)?.tools;
      if (!granted) return refuse('agent_not_declared');
    }
    if (!input.runtimeId) return refuse('runtime_unavailable');

    const at = now();
    await store.failSilent(ref.tenantId, ref.objectId, assignment.agentRef, new Date(at.getTime() - RUN_SILENT_AFTER_MS), STOPPED_REPORTING, at);
    const record: RunInput = {
      sessionId: ref.sessionId, agentRef: assignment.agentRef, agentKind: assignment.agentKind, agentName: assignment.name,
      runtimeId: input.runtimeId, projectId: await this.deps.projectId(ref), instructions, model: assignment.session?.model ?? null,
      access, startedBy: input.userId,
    };
    const run = await store.start(ref.tenantId, ref.objectId, record, checkInputs(access.acceptance), at);
    if (!run) return refuse('already_running');
    return {
      ok: true,
      run: toRunView(run, await store.children(ref.tenantId, run.id), at),
      brief: briefOf(run.id, record, toolsWithin(access, granted)),
    };
  }

  /**
   * The newest runs with their verdicts; a run's steps are in `detail`. Polled by everyone with the board open, so it reads
   * nothing it does not answer with. Not cached: every heartbeat changes what it says (a run is `unresponsive` by the clock and
   * the last report), so a cached copy would be invalidated as often as it is read, and the cache's other locations would still
   * show a stopped run as working.
   */
  async list(ref: SessionRef): Promise<SessionAgentRunView[]> {
    const { store, now } = this.deps;
    const runs = await store.list(ref.tenantId, ref.objectId, LIST_LIMIT);
    const children = await store.checksWithEvidence(ref.tenantId, ref.objectId, runs.map((run) => run.id));
    return runs.map((run) => toRunView(run, children, now()));
  }

  async detail(ref: SessionRef, runId: number): Promise<RunResult<{ run: SessionAgentRunDetail }>> {
    const run = await this.runOf(ref, runId);
    return run ? { ok: true, run: await this.view(ref, run) } : refuse('not_found');
  }

  private async view(ref: SessionRef, run: SessionRunRow): Promise<SessionAgentRunDetail> {
    return toRunDetail(run, await this.deps.store.children(ref.tenantId, run.id), this.deps.now());
  }

  /**
   * What the runtime reports, and its heartbeat (an empty list is one). Answers the run's status, so a cancelled run stops, and
   * every message the host has not yet said it delivered.
   */
  async report(ref: SessionRef, runId: number, userId: string, events: readonly ReportedEvent[], delivered: readonly number[]): Promise<RunResult<{ status: string; accepted: boolean; controls: PendingControl[] }>> {
    const { store, now } = this.deps;
    const run = await this.runOf(ref, runId);
    if (!run) return refuse('not_found');
    if (run.input.startedBy !== userId) return refuse('not_yours');
    if (run.status !== 'running') return { ok: true, status: run.status, accepted: false, controls: [] };

    const at = now();
    const room = events.length === 0 || await store.countSteps(ref.tenantId, runId, HOST_STEP_TYPES) + events.length <= HOST_STEPS_MAX;
    if (room) {
      await store.addSteps(ref.tenantId, runId, events.map(({ ok, ...event }) => ({ input: boundedStep(event), ok: ok !== false })), at);
    }
    await store.acknowledgeControls(ref.tenantId, runId, delivered, at);
    await store.touch(ref.tenantId, runId, at);
    const waiting = await store.queuedControls(ref.tenantId, runId);
    return { ok: true, status: run.status, accepted: room, controls: waiting.map(({ id, input }) => ({ id, message: input.message })) };
  }

  async finish(ref: SessionRef, runId: number, userId: string, end: { outcome: RunOutcome; summary?: string; models: readonly string[]; error?: string }): Promise<RunResult<{ run: SessionAgentRunDetail }>> {
    const run = await this.runOf(ref, runId);
    if (!run) return refuse('not_found');
    if (run.input.startedBy !== userId) return refuse('not_yours');
    const moved = await this.deps.store.move(ref.tenantId, runId, ['running'], end.outcome, {
      output: { ...(end.summary ? { summary: end.summary } : {}), models: [...new Set(end.models)] },
      error: end.error ?? null,
    }, this.deps.now());
    return moved ? { ok: true, run: await this.view(ref, moved) } : refuse('not_running');
  }

  /** Stop it. From here the API refuses the run's canvas calls, whether or not its runtime has heard yet. */
  async cancel(ref: SessionRef, runId: number): Promise<RunResult<{ run: SessionAgentRunDetail }>> {
    if (!(await this.runOf(ref, runId))) return refuse('not_found');
    const moved = await this.deps.store.move(ref.tenantId, runId, ['running'], 'cancelled', {}, this.deps.now());
    return moved ? { ok: true, run: await this.view(ref, moved) } : refuse('not_running');
  }

  /** Leave the agent a message. It is delivered when the runtime next reports, so the answer says it is waiting, not that it was heard. */
  async steer(ref: SessionRef, runId: number, userId: string, message: string): Promise<RunResult<{ control: PendingControl }>> {
    const run = await this.runOf(ref, runId);
    if (!run) return refuse('not_found');
    if (run.status !== 'running') return refuse('not_running');
    const id = await this.deps.store.addControl(ref.tenantId, runId, { message, sentBy: userId }, this.deps.now());
    return { ok: true, control: { id, message } };
  }

  /** Judge a finished run's criteria. Running it again replaces the verdicts. */
  async review(ref: SessionRef, runId: number, userId: string): Promise<RunResult<{ run: SessionAgentRunDetail }>> {
    const { store, now } = this.deps;
    const run = await this.runOf(ref, runId);
    if (!run) return refuse('not_found');
    if (!(FINISHED_STATUSES as readonly string[]).includes(run.status)) return refuse('still_running');

    const readBack = await this.readBackObjects(ref, run, await store.children(ref.tenantId, runId));
    const children = await store.children(ref.tenantId, runId);
    const result = await reviewRun({
      tenantId: ref.tenantId, userId, projectId: run.input.projectId, instructions: run.input.instructions,
      workerModels: [...new Set(run.output?.models ?? [])],
      checks: children.filter((row): row is RunRow & { input: CheckInput } => row.kind === CHECK_KIND),
      steps: stepsForReview(children, readBack),
    }, this.deps.reviewer(ref, userId, run.input.projectId));

    const at = now();
    for (const check of result.checks) await store.saveCheck(ref.tenantId, check.checkId, CHECK_STATUS[check.verdict], check.output, at);
    // Last, so a verdict never cites a step that is gone before the one that replaces it is stored.
    await store.dropReadBacks(ref.tenantId, runId, [...readBack]);
    await store.saveOutput(ref.tenantId, runId, { ...run.output, review: { at: at.toISOString(), model: result.model, problem: result.problem } }, at);
    const reviewed = await this.runOf(ref, runId);
    return reviewed ? { ok: true, run: await this.view(ref, reviewed) } : refuse('not_found');
  }

  /**
   * Store the objects the run changed last, as they stand now: what a criterion about the result is judged on. Answers the event
   * ids written. A run that holds all the steps it keeps is read back too: these replace the ones of the review before.
   */
  private async readBackObjects(ref: SessionRef, run: SessionRunRow, children: readonly RunRow[]): Promise<ReadonlySet<string>> {
    const { store, now } = this.deps;
    const wrote = children.map((row) => (row.kind === STEP_KIND ? row.input as StepInput : null)).filter((step) => step?.type === 'canvas' && step.wrote);
    const ids = [...new Set(wrote.flatMap((step) => step!.objectIds).reverse())].slice(0, REVIEWED_OBJECTS_MAX);
    const objects = await store.objects(ref.sessionId, ids);
    const at = now();
    const steps = objects.map((object) => ({
      input: boundedStep({
        eventId: `object:${object.id}:${at.getTime()}`, type: 'object', title: `${object.kind} as it stands after the run`,
        detail: JSON.stringify(object.content), objectIds: [object.id],
      }),
      ok: true,
    }));
    await store.addSteps(ref.tenantId, run.id, steps, at);
    return new Set(steps.map(({ input }) => input.eventId));
  }
}
