/**
 * Browser agent runner — the portable, transport-injected agent loop that runs
 * INSIDE the browser tab (the PWA / in-browser runtime). It claims a pending `browser`
 * dispatch from the platform, runs the agent step through the configured model
 * transport, and reports the
 * terminal result — which drives autonomous swimlane advancement server-side.
 *
 * Pure orchestration with an injected {@link BrowserRuntimeTransport}; the
 * concrete transport (transport.ts) is backed by the API client. The transport
 * boundary is the only thing that touches the network.
 */
import { defaultModelFor } from '@builderforce/model-catalog';
import { measureWorkflow, type WorkflowSink } from '@builderforce/agent-run/workflow-metrics';
import { BROWSER_WORKER_ENTRY, isToolsUnsupported, type BrowserToolHost, type ModelTurn, type ModelTurnCall, type WorkflowMeasure } from './workerMessages';
import { runWithTools, type WorkerPorts } from './workerRun';

export interface ClaimedDispatch {
  dispatchId: string;
  /** The agent's own model, as a gateway id (`<vendor>/<model>`). */
  model: string | null;
  role: string;
  input: string | null;
  taskId: number | null;
  /** When present, the task targets a repo and the agent should CODE (clone /
   *  edit / push via the git-proxy), not just reason. */
  repo?: { repoId: string; defaultBranch: string | null } | null;
}

/** Result of a coding step: a terminal status the runner reports verbatim. */
export interface CodeResult {
  status: 'completed' | 'failed';
  output?: string;
  error?: string;
}

export interface RunHandlers extends WorkerPorts {
  /** Executes the in-browser coding flow for a repo-targeted dispatch. */
  code?: (dispatch: ClaimedDispatch) => Promise<CodeResult>;
  /**
   * Tools only this tab can answer (the `runtime.*` tools of a browser run). With a
   * transport that speaks tool calls, a reasoning dispatch runs as a tool loop.
   */
  tools?: BrowserToolHost;
  /**
   * Where the worker's workflow spans go (the claim as `start`, each model turn and tool call, the report as `settle`·`host_settle`).
   * Measurement only (the pipeline bench's before-baseline for D1): absent, nothing is timed and the run is the same.
   */
  workflow?: WorkflowSink;
}

export interface ModelCall {
  model: string;
  prompt: string;
  /** Only legacy transports need the fallback id. Shared streams leave Auto unpinned. */
  auto?: true;
}

export function dispatchModel(model: string | null): Pick<ModelCall, 'model' | 'auto'> {
  const pin = model?.trim();
  return pin ? { model: pin } : { model: DEFAULT_BROWSER_MODEL, auto: true };
}

export interface BrowserRuntimeTransport {
  /** Claim the next pending browser dispatch for this worker, or null if none. */
  claim(): Promise<ClaimedDispatch | null>;
  /** Run one prose or coding completion under the host's model policy. */
  callModel(call: ModelCall): Promise<string>;
  stream?: WorkerPorts['stream'];
  /** One model turn that may call tools — what the tool loop drives. Optional: a transport without it runs prose-only. */
  callModelTurn?(call: ModelTurnCall): Promise<ModelTurn>;
  /** Report the terminal result; the server advances the ticket from here. */
  report(
    dispatchId: string,
    result: { status: 'completed' | 'failed'; output?: string; error?: string },
  ): Promise<void>;
  /** Open a PR server-side after the worker pushed its branch (token stays
   *  server-side). Returns the PR url+number, or null when the provider does not
   *  support automated PRs (the branch is still pushed). */
  openPullRequest(
    dispatchId: string,
    pr: { branch: string; base?: string; title?: string; body?: string },
  ): Promise<{ url: string; number: number } | null>;
}

export type RunOutcome = 'idle' | 'completed' | 'failed';

/** Default model used when an assignment did not pin one. */
export const DEFAULT_BROWSER_MODEL = defaultModelFor('browserAgent');

/**
 * Claim and run exactly one dispatch. Returns:
 *  - 'idle'      — nothing to claim
 *  - 'completed' — the agent produced output and reported success
 *  - 'failed'    — the agent step threw; reported as failed (never silently dropped)
 */
export async function runOnce(
  transport: BrowserRuntimeTransport,
  handlers: RunHandlers = {},
): Promise<RunOutcome> {
  const sink = handlers.workflow;
  const dispatch = await measureWorkflow(sink, { entryPoint: BROWSER_WORKER_ENTRY, step: 0 }, 'start', () => transport.claim());
  if (!dispatch) return 'idle';
  const measure: WorkflowMeasure | undefined = sink ? { sink, scope: { runId: dispatch.dispatchId, entryPoint: BROWSER_WORKER_ENTRY } } : undefined;
  /** The reasoning step's terminal report, timed as the run's settle. */
  const reportReasoning = (result: Parameters<BrowserRuntimeTransport['report']>[1]): Promise<void> =>
    measureWorkflow(sink, { runId: dispatch.dispatchId, entryPoint: BROWSER_WORKER_ENTRY, step: 0, operation: 'host_settle' }, 'settle', () => transport.report(dispatch.dispatchId, result));

  // Coding mode: the task targets a repo and a code handler is available →
  // clone / edit / push in-browser. Otherwise fall back to reasoning.
  if (dispatch.repo && handlers.code) {
    try {
      const r = await handlers.code(dispatch);
      await transport.report(
        dispatch.dispatchId,
        r.status === 'completed'
          ? { status: 'completed', output: r.output }
          : { status: 'failed', error: r.error },
      );
      return r.status;
    } catch (err) {
      await transport.report(dispatch.dispatchId, {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
      });
      return 'failed';
    }
  }

  const prompt = taskText(dispatch);

  try {
    const output = await reason(transport, handlers, prompt, dispatch, measure);
    await reportReasoning({ status: 'completed', output });
    return 'completed';
  } catch (err) {
    await reportReasoning({
      status: 'failed',
      error: err instanceof Error ? err.message : String(err),
    });
    return 'failed';
  }
}

/**
 * The reasoning step: a tool loop when there are tools and the transport speaks tool
 * calls, else (or when the model turns tools down) one prose completion.
 */
async function reason(transport: BrowserRuntimeTransport, handlers: RunHandlers, prompt: string, dispatch: ClaimedDispatch, measure?: WorkflowMeasure): Promise<string> {
  const target = dispatchModel(dispatch.model);
  // A prose completion is one model turn too: timed as such when the run is measured.
  const prose = (): Promise<string> =>
    measureWorkflow(measure?.sink, { ...measure?.scope, entryPoint: BROWSER_WORKER_ENTRY, step: 0, operation: 'model_request' }, 'kernel', () => transport.callModel({ ...target, prompt }));
  const { tools } = handlers;
  const stream = handlers.stream ?? transport.stream;
  if (!tools || (!stream && !transport.callModelTurn)) return prose();
  try {
    return await runWithTools(transport.callModelTurn?.bind(transport), tools, target.model, prompt, measure, {
      ...handlers, stream, role: dispatch.role, strict: !target.auto, runKey: `browser-worker:${dispatch.dispatchId}`,
    });
  } catch (error) {
    if (!isToolsUnsupported(error)) throw error;
    return prose();
  }
}

/**
 * Drain the queue: keep claiming + running until `idle` (no more work) or until
 * `maxIterations` is hit (a safety bound so a runaway queue can't spin forever).
 * Returns the per-run outcomes in order.
 */
export async function runLoop(
  transport: BrowserRuntimeTransport,
  opts: { maxIterations?: number; handlers?: RunHandlers } = {},
): Promise<RunOutcome[]> {
  const max = opts.maxIterations ?? 100;
  const outcomes: RunOutcome[] = [];
  for (let i = 0; i < max; i++) {
    const outcome = await runOnce(transport, opts.handlers ?? {});
    outcomes.push(outcome);
    if (outcome === 'idle') break;
  }
  return outcomes;
}

function taskText(dispatch: ClaimedDispatch): string {
  return dispatch.input?.trim() || 'No task description was provided.';
}

/** Display label retained for dispatch consumers. The run receives the role and task separately. */
export function buildPrompt(dispatch: ClaimedDispatch): string {
  return [dispatch.role, taskText(dispatch)].join('\n');
}
