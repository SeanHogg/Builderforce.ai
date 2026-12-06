/**
 * Browser agent runner — the portable, transport-injected agent loop that runs
 * INSIDE the browser tab (the PWA / in-browser runtime). It claims a pending `browser`
 * dispatch from the platform, runs the agent step against the user's OWN model
 * (the LLM call routes through the BuilderForce gateway), and reports the
 * terminal result — which drives autonomous swimlane advancement server-side.
 *
 * Pure orchestration with an injected {@link BrowserRuntimeTransport}; the
 * concrete transport (transport.ts) is backed by the API client. The transport
 * boundary is the only thing that touches the network.
 */
import { defaultModelFor } from '@builderforce/model-catalog';
import { isToolsUnsupported,runWithTools, type BrowserToolHost, type ModelTurn, type ModelTurnCall } from './toolLoop';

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

export interface RunHandlers {
  /** Executes the in-browser coding flow for a repo-targeted dispatch. */
  code?: (dispatch: ClaimedDispatch) => Promise<CodeResult>;
  /**
   * Tools only this tab can answer (the `runtime.*` tools of a browser run). With a
   * transport that speaks tool calls, a reasoning dispatch runs as a tool loop.
   */
  tools?: BrowserToolHost;
}

export interface ModelCall {
  model: string;
  prompt: string;
}

export interface BrowserRuntimeTransport {
  /** Claim the next pending browser dispatch for this worker, or null if none. */
  claim(): Promise<ClaimedDispatch | null>;
  /** Run one model completion through the gateway with the agent's own model. */
  callModel(call: ModelCall): Promise<string>;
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
  const dispatch = await transport.claim();
  if (!dispatch) return 'idle';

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

  const model = (dispatch.model ?? '').trim() || DEFAULT_BROWSER_MODEL;
  const prompt = buildPrompt(dispatch);

  try {
    const output = await reason(transport, handlers.tools, model, prompt);
    await transport.report(dispatch.dispatchId, { status: 'completed', output });
    return 'completed';
  } catch (err) {
    await transport.report(dispatch.dispatchId, {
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
async function reason(transport: BrowserRuntimeTransport, tools: BrowserToolHost | undefined, model: string, prompt: string): Promise<string> {
  if (!tools || !transport.callModelTurn) return transport.callModel({ model, prompt });
  try {
    return await runWithTools((call) => transport.callModelTurn!(call), tools, model, prompt);
  } catch (error) {
    if (!isToolsUnsupported(error)) throw error;
    return transport.callModel({ model, prompt });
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

/** Compose the agent's task prompt from the dispatch. */
export function buildPrompt(dispatch: ClaimedDispatch): string {
  const header = `You are the "${dispatch.role}" agent. Complete the following task and return your result.`;
  const body = (dispatch.input ?? '').trim() || 'No task description was provided.';
  return `${header}\n\n${body}`;
}
