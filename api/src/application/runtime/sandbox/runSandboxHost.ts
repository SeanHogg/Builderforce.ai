import { executionContainer } from './executionContainer';
/**
 * The run's sandbox, as the run's CloudRunnerDO holds it — the one place a durable run
 * decides which sandbox it has, opens it, hands it to each tick and closes it.
 *
 * Two kinds, one {@link RunSandbox}:
 *   • `container` — the Cloudflare Container (`exec:<id>`), called over HTTP. Opened on
 *     the prep tick; any later call reopens it if the instance was recycled.
 *   • `actions` — the GitHub Actions runner the dispatch queued. It cannot be called, so
 *     it long-polls this DO ({@link handleRunnerPoll}) and the engine's requests wait in a
 *     {@link SandboxMailbox}. Ticks hold until the runner has said hello.
 *
 * A run with neither (no binding, no clonable repo, the container could not open) runs
 * without a shell — the git-API tools only — and its timeline says why.
 */
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { recordCloudToolEvent } from '../cloudToolEvents';
import { createContainerSandbox, openRunSandbox, type RunSandbox, type SandboxTarget } from './runSandbox';
import { buildSandboxOpenSpec } from './sandboxOpenSpec';
import { nextCapacityWait, type SandboxOpenWait } from './sandboxOpenWait';
import { createMailboxSandbox, SandboxMailbox, type SandboxMailPoll } from './sandboxMailbox';
import { reportCaughtError, reportedFallback } from '../../observability/caughtErrorReporter';
import type { PlanLimitRefusalInput } from '@builderforce/spend-contract';
import { containerMinutesGate } from '../../credits/containerMinutesGate';
import { shellNeedsOf } from './runNeedsShell';

export type RunSandboxKind = 'container' | 'actions';

/** The prep tick's answer: the sandbox the run has (or none), or a wait the cursor must carry to the next tick. */
type SandboxPrepared =
  /** `shellRefusal` is set when the run needed a shell and the plan's container minutes were spent. */
  | { kind: RunSandboxKind | undefined; shellRefusal?: PlanLimitRefusalInput }
  | { wait: SandboxOpenWait; delayMs: number }
  | { refused: { code: string; error: string } };

/** What the host needs to know about the run. */
interface SandboxRun {
  executionId: number;
  tenantId: number;
  projectId: number;
  taskId: number;
  cloudAgentRef?: string;
  /** The ticket and dispatch payload the run was started with: what {@link runNeedsShell} reads. */
  taskTitle?: string | null;
  taskDescription?: string | null;
  payload?: string | null;
}

/** The slice of DO storage the host keeps its one flag in. */
export interface SandboxHostStorage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}

/** Set once the Actions runner first polls — ticks hold until then. */
const RUNNER_SEEN_KEY = 'sandboxRunnerSeen';
/** How long an Actions run waits for GitHub to schedule its runner before failing. */
export const ACTIONS_RUNNER_WAIT_MS = 20 * 60_000;

export class RunSandboxHost {
  private mailbox = new SandboxMailbox();

  constructor(private readonly env: Env, private readonly db: Db, private readonly storage: SandboxHostStorage) {}

  private containerTarget(run: SandboxRun): SandboxTarget | null {
    const ns = this.env.AGENT_CONTAINER;
    return ns ? executionContainer(this.env, ns, run.executionId, run.taskId) : null;
  }

  private note(run: SandboxRun, result: string, detail: Record<string, unknown>): Promise<unknown> {
    return recordCloudToolEvent(this.db, {
      tenantId: run.tenantId, cloudAgentRef: run.cloudAgentRef, executionId: run.executionId,
      toolName: 'runtime.sandbox', category: 'planning', detail: { kind: 'container', ...detail }, result,
    }).catch(reportedFallback(undefined, { source: 'application/runtime/sandbox/runSandboxHost.ts', operation: 'recordSandboxOpened', context: { executionId: run.executionId } }));
  }

  /**
   * The container-minutes gate before anything is provisioned: the plan's allowance, then credits
   * past it, then a refusal. A lookup that fails admits the run (the gate bounds spend, it is not a
   * second point of failure) and is reported.
   */
  private async shellRefusalFor(run: SandboxRun): Promise<PlanLimitRefusalInput | null> {
    try {
      return await containerMinutesGate.check(this.db, this.env, run.tenantId);
    } catch (error) {
      reportCaughtError(error, { source: 'application/runtime/sandbox/runSandboxHost.ts', operation: 'containerMinutesGate', context: { executionId: run.executionId, tenantId: run.tenantId } });
      return null;
    }
  }

  /**
   * The prep tick: which sandbox this run has. An Actions run always has its runner. Any
   * other run gets the container ONLY when it needs a shell ({@link runNeedsShell}: tests, a
   * build, a linter, an explicit shell tool), a container is bound, the repository can be cloned
   * and the plan's container minutes allow it; it is opened now so the clone and the preview warm
   * while the first turn is in flight. Every other run stays on the runner with the git-API tools
   * and provisions nothing.
   */
  async prepare(
    run: SandboxRun, executor: 'durable' | 'github_actions',
    /** The capacity wait the run already carries (none on the first attempt) and the clock — injected for tests. */
    waiting?: SandboxOpenWait, now: number = Date.now(),
  ): Promise<SandboxPrepared> {
    if (executor === 'github_actions') return { kind: 'actions' };
    // A caller that cannot say what the run is for (no ticket text, no payload) keeps the previous
    // behaviour and gets the sandbox; the durable runner always states it, so a real run is decided.
    const needs = shellNeedsOf({ title: run.taskTitle, description: run.taskDescription, payload: run.payload });
    const planKnown = run.taskTitle !== undefined || run.taskDescription !== undefined || run.payload !== undefined;
    if (planKnown && needs.length === 0) return { kind: undefined };
    const target = this.containerTarget(run);
    if (!target) return { kind: undefined };
    const refusal = await this.shellRefusalFor(run);
    if (refusal) {
      await this.note(run, 'This run needs a shell, but the workspace has used its container minutes and has no credits to cover more: it edits through the git API and has no shell.', { opened: false, reason: refusal.code, needs, refusal });
      return { kind: undefined, shellRefusal: refusal };
    }
    const spec = await buildSandboxOpenSpec(this.env, this.db, run);
    if (!spec) return { kind: undefined };
    const opened = await openRunSandbox(target, spec);
    const note = (result: string, detail: Record<string, unknown>) => this.note(run, result, detail);
    if (opened.ok) {
      await note('Run sandbox ready: a shell and a clone of the ticket branch.', { opened: true });
      return { kind: 'container' };
    }
    // The container pool is full (shared with live previews): wait for an instance on later ticks instead of
    // giving the run up its shell. Any other failure falls through to the no-shell path, as before.
    if (opened.code === 'repo_too_large' || opened.code === 'workspace_inside_checkout') {
      const error = opened.error ?? 'The sandbox refused to clone this repository.';
      await note(error, { opened: false, reason: opened.code });
      return { refused: { code: opened.code, error } };
    }
    const step = opened.capacity ? nextCapacityWait(waiting, now) : undefined;
    if (step && !step.exhausted) {
      await note(
        `Waiting for a sandbox: every container is in use. Retrying in ${Math.round(step.delayMs / 1000)}s (attempt ${step.wait.attempts}).`,
        { opened: false, waiting: true, reason: opened.error, attempts: step.wait.attempts },
      );
      return { wait: step.wait, delayMs: step.delayMs };
    }
    const gaveUp = step?.exhausted ? ` after waiting ${Math.round(step.waitedMs / 60_000)} min for a free container` : '';
    await note(
      `The run sandbox could not open${gaveUp} (${opened.error}) — this run edits through the git API and has no shell.`,
      { opened: false, reason: opened.error, ...(step?.exhausted ? { capacityWaitExhausted: true } : {}) },
    );
    return { kind: undefined };
  }

  /** The sandbox for one tick, or undefined for a run without one. */
  forTick(run: SandboxRun, kind: RunSandboxKind | undefined): RunSandbox | undefined {
    if (kind === 'actions') return createMailboxSandbox(this.mailbox);
    if (kind !== 'container') return undefined;
    const target = this.containerTarget(run);
    return target
      ? createContainerSandbox({ target, executionId: run.executionId, openSpec: () => buildSandboxOpenSpec(this.env, this.db, run) })
      : undefined;
  }

  /** An Actions run whose runner has not polled yet holds its tick. */
  async awaitingRunner(kind: RunSandboxKind | undefined): Promise<boolean> {
    return kind === 'actions' && !(await this.storage.get<boolean>(RUNNER_SEEN_KEY));
  }

  /**
   * The Actions runner's poll for the engine's next request. `runLive` is whether the run
   * still has its persisted cursor: the cursor outlives a park (the run resumes from it)
   * and is deleted when the run ends. The mailbox's own `closed` flag is memory only, so
   * after a Durable Object eviction a runner of an ENDED run would read a fresh open mailbox
   * and idle to the job timeout with its background jobs alive. No cursor ⇒ it is told to stop.
   */
  async handleRunnerPoll(runLive: boolean): Promise<SandboxMailPoll> {
    if (!runLive) return { close: true };
    await this.storage.put(RUNNER_SEEN_KEY, true);
    return this.mailbox.next();
  }

  /** The Actions runner's result for one request. */
  handleRunnerResult(id: string, result: unknown): boolean {
    return this.mailbox.resolve(id, result);
  }

  /**
   * The run is parked on a human question. An Actions runner is released (its job burns
   * the tenant's minutes while it waits); a container keeps its clone until it sleeps.
   */
  async park(kind: RunSandboxKind | undefined): Promise<void> {
    if (kind !== 'actions') return;
    this.mailbox.close();
    await this.storage.put(RUNNER_SEEN_KEY, false);
  }

  /** The parked run resumes: an Actions run gets a fresh mailbox for its new runner. */
  reopen(kind: RunSandboxKind | undefined): void {
    if (kind === 'actions') this.mailbox = new SandboxMailbox();
  }

  /** The run is over: release the sandbox. */
  async close(run: SandboxRun, kind: RunSandboxKind | undefined): Promise<void> {
    if (kind === 'actions') this.mailbox.close();
    else if (kind === 'container') await this.forTick(run, kind)?.close();
  }
}
