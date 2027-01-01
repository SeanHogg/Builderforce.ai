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
import { RUN_STEP_TOOLS, RUNTIME_STOPPED, STEP_LIMIT, type SessionAgentRunEnd, type SessionAgentRunEvent, type SessionAgentRunReport, type SessionRunBrief } from "./contract.js";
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
  api: {
    report(sessionId: string, runId: number, events: SessionAgentRunEvent[], delivered: number[]): Promise<SessionAgentRunReport>;
    finish(sessionId: string, runId: number, end: SessionAgentRunEnd): Promise<unknown>;
    review(sessionId: string, runId: number): Promise<unknown>;
  };
  /** One chat-completions body to the model gateway; its JSON answer. */
  complete(body: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
  canvas: CanvasToolHttpClient;
  /** What the API holds about the run changed. */
  onStored(): void;
  /** Something went wrong beside the run's own outcome: the host reports it. */
  onFault(what: string, error: unknown): void;
}

export interface HostedRun {
  /** Hear what people asked of the run now, instead of at the next report. */
  hear(): Promise<void>;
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
const NOBODY_ANSWERS = "Nobody can answer during this run. Decide within your instructions, or finish and say what you need from a person.";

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

export function hostSessionRun({ brief, runtime, api, complete, canvas, onStored, onFault }: SessionRunHostDeps): HostedRun {
  const { sessionId, runId } = brief;
  const models = new Set<string>();
  /** The API says the run is over: nothing is left to finish. */
  let endedByApi = false;
  let runtimeLost = false;
  let hostRunId: string | undefined;

  const agent: EnvAgentDeclaration = {
    id: AGENT_KEY, role: "agent", tools: brief.tools, budget: { steps: MAX_STEPS },
    instructions: `You are ${brief.agent.name}, working in a shared canvas session.`,
  };
  const host = createEnvAgentHost({
    agents: [agent],
    model: createRelayModelTransport({
      async complete(body, signal) {
        const answer = await complete({ ...body, ...(brief.model ? { model: brief.model } : {}) }, signal);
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
    if (hostRunId) void host.cancel(hostRunId).catch((error: unknown) => onFault("Stopping a session agent", error));
  };
  const reporter = createRunReporter({
    send: (events, delivered) => api.report(sessionId, runId, events, delivered),
    async onMessage(message) {
      await host.steer(await started, message);
      reporter.push({ type: "note", tool: RUN_STEP_TOOLS.message, ...titled(message) });
    },
    onEnded: () => { endedByApi = true; stopWorking(); },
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
    if (endedByApi || runtimeLost) stopWorking();
    return id;
  });
  const offRuntime = runtime.session.onState(() => {
    if (runtimeLost || !runtime.session.stopped?.()) return;
    runtimeLost = true;
    stopWorking();
  });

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

  const work = async () => {
    let end: ReturnType<typeof endOf>;
    try {
      const outcome = await host.settled(await started, { consume: true });
      end = endOf(outcome);
      if (isRunCancelled(outcome) && runtimeLost) end = { outcome: "failed", error: RUNTIME_STOPPED };
    } catch (error) {
      onFault("Running a session agent", error);
      end = { outcome: "failed", error: (error instanceof Error ? error.message : String(error)).slice(0, ERROR_MAX) };
    }
    if (!endedByApi && !runtimeLost) checkServices();
    await reporter.flush();
    reporter.stop();
    if (endedByApi) return;
    await api.finish(sessionId, runId, { ...end, models: [...models].slice(0, 20) });
    onStored();
    await api.review(sessionId, runId);
  };

  const over = work()
    // A run that could not be finished reads as unresponsive, and one that was not reviewed offers the check again.
    .catch((error: unknown) => onFault("Finishing a session agent run", error))
    .finally(() => { reporter.stop(); offRuntime(); onStored(); });
  return { hear: () => reporter.flush(), over };
}
