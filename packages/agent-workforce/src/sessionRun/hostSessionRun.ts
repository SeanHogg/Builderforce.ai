/**
 * ONE session-agent run, worked in the app's runtime: the environment's own agent host (`createEnvAgentHost`) with the brief the
 * API gave. Every canvas call goes to the brief's route as this run's, so the API applies the saved access and writes the call
 * into the run; this host adds what only it sees (the agent's words, the state of the app's services) and the models that answered.
 *
 * Shared by the browser tab (`frontend/src/lib/sessionAgents`) and the container of a scheduled run (`headlessSessionAgents.ts`).
 */
import { createEnvAgentHost, createRelayModelTransport, type EnvAgentDeclaration } from "@builderforce/agent-env";
import { isRunCancelled, type RunMessage, type RunOutcome } from "@builderforce/agent-run";
import { canvasAgentToolOf } from "@builderforce/creation-canvas-contract";
import { canvasToolExtension } from "../canvasToolExtension.js";
import { grantedCanvasToolSchemas, type CanvasToolHttpClient } from "../canvasToolHttp.js";
import { isGoneOrForbidden, refusalCodeOf } from "../fetchJson.js";
import { answerWithin, retryWithin } from "./boundedRetry.js";
import { CHANGES_WAITING, NOT_RUNNING, REPORT_REFUSED, RUN_STEP_TOOLS, RUNTIME_STOPPED, STEP_LIMIT, type SessionAgentRunEnd, type SessionAgentRunEvent, type SessionAgentRunReport, type SessionRunBrief } from "./contract.js";
import { createRunReporter } from "./runReporter.js";

/** The running app the agent works in. */
export interface SessionRunRuntime {
  id: string;
  session: {
    services(): ReadonlyArray<{ id: string; label?: string; state: string; error?: string }>;
    /** Hear it change, or be stopped. Returns the unsubscribe. */
    onState(listener: () => void): () => void;
    stopped?(): boolean;
  };
}

export interface SessionRunHostDeps {
  brief: SessionRunBrief;
  runtime: SessionRunRuntime;
  /** `signal` gives the request up once this host no longer waits for its answer. */
  api: {
    report(sessionId: string, runId: number, events: SessionAgentRunEvent[], delivered: number[], signal: AbortSignal): Promise<SessionAgentRunReport>;
    finish(sessionId: string, runId: number, end: SessionAgentRunEnd, signal: AbortSignal): Promise<unknown>;
    review(sessionId: string, runId: number, signal: AbortSignal): Promise<unknown>;
  };
  /** One chat-completions body to the model gateway; its JSON answer. */
  complete(body: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
  canvas: CanvasToolHttpClient;
  /** What the API holds about the run changed. */
  onStored(): void;
  /** Something went wrong beside the run's own outcome: the host reports it. */
  onFault(what: string, error: unknown): void;
  /** How the run ended could not be stored. `save` tries again: true once nothing is left to save. Called before `over` settles. */
  onUnsaved?(save: () => Promise<boolean>): void;
  /** How the run ended will never be stored: the run is gone, or is not this person's to write. Called instead of `onUnsaved`, or by its `save`. */
  onDiscarded?(error: unknown): void;
  /** How long the last steps, and then the result, are each tried again for. */
  saveWithinMs?: number;
}

export interface HostedRun {
  /** Hear what people asked of the run now, instead of at the next report. */
  hear(): Promise<void>;
  /** The agent is still at work in the runtime. False while its result is only being stored and checked. */
  working(): boolean;
  /** Settles once the run is over, finished and reviewed (or could not be). Never rejects. */
  over: Promise<void>;
}

/** The declaration's key. The agent's real identity is the brief's; this names it inside the host only. */
const AGENT_KEY = "session-agent";
const MAX_STEPS = 80;
const TITLE_MAX = 200;
const DETAIL_MAX = 19_000;
const SUMMARY_MAX = 4_000;
const ERROR_MAX = 2_000;
const SAVE_WITHIN_MS = 90_000;
/** A report or a finish that has not answered by now is tried again. */
const API_CALL_MS = 30_000;
/** A check takes a model's answer. */
const REVIEW_MS = 300_000;
/** The gateway bounds each vendor it tries, and nothing bounds the call itself: a connection that hangs would hold the run for good. */
const MODEL_CALL_MS = 300_000;
const NOBODY_ANSWERS = "Nobody can answer during this run. Decide within your instructions, or finish and say what you need from a person.";

/** A message came after the agent had finished. */
class AgentEnded extends Error {}

const textOf = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

/** The models an answer says served it. */
function servedModels(answer: unknown): string[] {
  const body = answer as { model?: unknown; _builderforce?: { resolvedModel?: unknown } } | null;
  return [textOf(body?._builderforce?.resolvedModel) ?? textOf(body?.model)].filter((id) => id !== null);
}

/** A long text as a step: its first line names it, the whole text is the detail. */
function titled(text: string): { title: string; detail?: string } {
  const title = text.split("\n", 1)[0]!.slice(0, TITLE_MAX);
  return title === text ? { title } : { title, detail: text.slice(0, DETAIL_MAX) };
}

/** How the run ended, as the API is told. */
function endOf(outcome: RunOutcome): Omit<SessionAgentRunEnd, "models"> {
  if (outcome.kind === "finished") return { outcome: "succeeded", ...(outcome.output.trim() ? { summary: outcome.output.trim().slice(0, SUMMARY_MAX) } : {}) };
  return { outcome: "failed", error: outcome.kind === "failed" ? outcome.reason.slice(0, ERROR_MAX) : STEP_LIMIT };
}

export function hostSessionRun({ brief, runtime, api, complete, canvas, onStored, onFault, onUnsaved, onDiscarded, saveWithinMs = SAVE_WITHIN_MS }: SessionRunHostDeps): HostedRun {
  const { sessionId, runId } = brief;
  const models = new Set<string>();
  /** The API says the run is over: nothing is left to finish. */
  let endedByApi = false;
  /** The API takes no more reports from here. How the run ended is still told. */
  let refused = false;
  let runtimeLost = false;
  let working = true;
  let hostRunId: string | undefined;

  const agent: EnvAgentDeclaration = {
    id: AGENT_KEY, role: "agent", tools: brief.tools, budget: { steps: MAX_STEPS },
    instructions: `You are ${brief.agent.name}, working in a shared canvas session.`,
  };
  const host = createEnvAgentHost({
    agents: [agent],
    model: createRelayModelTransport({
      async complete(body, signal) {
        // The run's own stop still ends the call at once.
        const answer = await answerWithin((given) => complete({ ...body, ...(brief.model ? { model: brief.model } : {}) }, given), MODEL_CALL_MS, "The model gateway", signal);
        for (const model of servedModels(answer)) models.add(model);
        return answer;
      },
    }),
    // The saved access grants canvas tools only, so a call to the environment itself is never allowed.
    environment: () => ({
      call: async (tool) => ({ ok: false, refusal: { code: "tool-not-allowed", tool, detail: "This agent works on the canvas only." } }),
    }),
    store: () => ({ load: () => undefined, save: () => undefined, durable: false, appended: (row) => noteOf(row) }),
    human: { ask: async () => ({ kind: "answered", answer: NOBODY_ANSWERS }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    extensions: () => canvasToolExtension(grantedCanvasToolSchemas(brief), async (name, args) =>
      canvas.call({ sessionId, agent: brief.canvasTool.agent, tool: canvasAgentToolOf(name)!.key, args })),
  });

  const stopWorking = () => {
    if (hostRunId && working) void host.cancel(hostRunId).catch((error: unknown) => onFault("Stopping a session agent", error));
  };
  const reporter = createRunReporter({
    send: (events, delivered) => answerWithin((signal) => api.report(sessionId, runId, events, delivered, signal), API_CALL_MS, "Reporting the run"),
    async onMessage(message) {
      const id = await started;
      if (!working) throw new AgentEnded();
      await host.steer(id, message);
      reporter.push({ type: "note", tool: RUN_STEP_TOOLS.message, ...titled(message) });
    },
    onUnread(message, error) {
      reporter.push({ type: "note", tool: RUN_STEP_TOOLS.unread, ok: false, ...titled(message) });
      if (!(error instanceof AgentEnded)) onFault("Giving a session agent a message", error);
    },
    onEnded: (why) => {
      if (why === "over") endedByApi = true;
      else refused = true;
      stopWorking();
    },
    onStored,
    onDropped: (events) => onFault("Recording a session agent's steps", new Error(
      `Run ${runId} holds as many steps as it keeps: ${events.length} not stored (${[...new Set(events.map(({ type }) => type))].join(", ")})`,
    )),
  });
  function noteOf(row: RunMessage) {
    const text = row.role === "assistant" ? row.content.trim() : "";
    if (text) reporter.push({ type: "note", tool: RUN_STEP_TOOLS.said, ...titled(text) });
  }

  const started = host.start(AGENT_KEY, {
    task: brief.prompt,
    correlation: { environmentId: brief.projectId === null ? sessionId : String(brief.projectId), runtimeId: runtime.id, correlationId: String(runId) },
  }).then(({ runId: id }) => {
    hostRunId = id;
    if (endedByApi || refused || runtimeLost) stopWorking();
    return id;
  });
  const hearRuntime = () => {
    if (runtimeLost || !runtime.session.stopped?.()) return;
    runtimeLost = true;
    stopWorking();
  };
  const offRuntime = runtime.session.onState(hearRuntime);
  // It may have been stopped while the API opened the run, and a runtime that is down says nothing more.
  hearRuntime();

  /** What the runtime itself can vouch for: each service that is up, and each that failed. */
  const checkServices = () => {
    for (const service of runtime.session.services()) {
      if (service.state !== "live" && service.state !== "failed") continue;
      reporter.push({
        type: "check", tool: RUN_STEP_TOOLS.service, title: `${service.label ?? service.id}: ${service.state}`.slice(0, TITLE_MAX),
        ok: service.state === "live", ...(service.error ? { detail: service.error.slice(0, DETAIL_MAX) } : {}),
      });
    }
  };

  /** Every step that waits is stored, or the time for it is up: then the result is saved without them. */
  const storeSteps = () => retryWithin(async () => {
    do {
      if (!(await reporter.flush())) throw new Error(`Run ${runId}: ${reporter.pending()} steps are not stored.`);
    } while (reporter.pending() > 0);
  }, saveWithinMs).catch((error: unknown) => onFault("Recording a session agent's steps", error));

  /** Tell the API how the run ended. False: it was over before this host said so, because somebody stopped it. */
  const store = (end: SessionAgentRunEnd) => retryWithin(async (failedBefore) => {
    try {
      await answerWithin((signal) => api.finish(sessionId, runId, end, signal), API_CALL_MS, "Finishing the run");
      return true;
    } catch (error) {
      // error-logging: not a fault. A try whose answer was lost may have been the one that ended it.
      if (refusalCodeOf(error) === NOT_RUNNING) return failedBefore > 0;
      throw error;
    }
  }, saveWithinMs);

  /** Store the result and have it checked. Rejects when it could not be stored; a check that failed is offered again. */
  const save = async (end: SessionAgentRunEnd) => {
    const stored = await store(end);
    onStored();
    if (!stored) return;
    await answerWithin((signal) => api.review(sessionId, runId, signal), REVIEW_MS, "Checking the run").catch((error: unknown) => {
      // Not a fault: changes of the run wait for a person, and it is checked once they are answered.
      if (refusalCodeOf(error) !== CHANGES_WAITING) onFault("Checking a session agent run", error);
    });
  };

  const work = async () => {
    let end: ReturnType<typeof endOf>;
    try {
      const outcome = await host.settled(await started, { consume: true });
      end = endOf(outcome);
      if (isRunCancelled(outcome) && (runtimeLost || refused)) end = { outcome: "failed", error: runtimeLost ? RUNTIME_STOPPED : REPORT_REFUSED };
    } catch (error) {
      onFault("Running a session agent", error);
      end = { outcome: "failed", error: (error instanceof Error ? error.message : String(error)).slice(0, ERROR_MAX) };
    }
    working = false;
    if (!endedByApi && !runtimeLost) checkServices();
    await storeSteps();
    if (endedByApi) return;
    const result = { ...end, models: [...models].slice(0, 20) };
    // The reporter goes on meanwhile: a run whose result is still being stored must not read as one whose host has gone.
    const settle = async (): Promise<boolean> => {
      try {
        await save(result);
        return true;
      } catch (error) {
        onFault("Finishing a session agent run", error);
        if (!isGoneOrForbidden(error)) return false;
        onDiscarded?.(error);
        return true;
      }
    };
    if (!(await settle())) onUnsaved?.(() => settle().finally(onStored));
  };

  const over = work()
    .catch((error: unknown) => onFault("Finishing a session agent run", error))
    .finally(() => { reporter.stop(); offRuntime(); onStored(); });
  return { hear: async () => { await reporter.flush(); }, working: () => working, over };
}
