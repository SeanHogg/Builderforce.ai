/**
 * A session's assigned agents, run by a host with no tab open: the container of a scheduled run. It goes through the same API
 * contract as the board (start, report, finish, review, and the brief's canvas route), as the person whose schedule it is, so
 * the saved access decides what each agent may do there too.
 */
import { createCanvasToolHttpClient } from "../canvasToolHttp.js";
import { callPlatform, type FetchJson } from "../fetchJson.js";
import { sessionAgentPaths, type SessionAgentRunReport, type SessionRunBrief } from "./contract.js";
import { agentsWithWork, runDueSessionAgents, type DueSessionAgent, type DueSessionAgentsOutcome } from "./dueSessionAgents.js";
import { hostSessionRun, type SessionRunHostDeps, type SessionRunRuntime } from "./hostSessionRun.js";

export interface HeadlessSessionAgentsDeps {
  sessionId: string;
  /** Names this run of the app. */
  runtimeId: string;
  /** The host's authenticated transport. Aborting it bounds everything below. */
  fetchJson: FetchJson;
  /** The model gateway's chat-completions route. */
  completionsPath: string;
  /** The agents must stop working within this time, and are then finished as ones whose app was stopped. */
  workMs: number;
  onFault(what: string, error: unknown): void;
}

/** Shorter than a tab's: the container keeps a minute back to finish its runs and have them checked. */
const SAVE_WITHIN_MS = 10_000;

/** The runtime, up until `workMs` passed. */
function timedRuntime(id: string, workMs: number): { runtime: SessionRunRuntime; end(): void } {
  const listeners = new Set<() => void>();
  let stopped = false;
  const timer = setTimeout(() => {
    stopped = true;
    for (const listener of [...listeners]) listener();
  }, workMs);
  return {
    runtime: {
      id,
      session: {
        // The workforce's own report vouches for the app; an agent of the session adds no check of its services here.
        services: () => [],
        stopped: () => stopped,
        onState: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
      },
    },
    end: () => clearTimeout(timer),
  };
}

/** Rejects when the agents could not be read, or when there are some and no time is left for them. */
export async function runHeadlessSessionAgents({ sessionId, runtimeId, fetchJson, completionsPath, workMs, onFault }: HeadlessSessionAgentsDeps): Promise<DueSessionAgentsOutcome> {
  const { agents } = await callPlatform<{ agents: DueSessionAgent[] }>(fetchJson, "Reading the session's agents", { method: "GET", path: sessionAgentPaths.agents(sessionId) });
  if (agentsWithWork(agents).length === 0) return { ran: 0, failures: [] };
  if (workMs <= 0) throw new Error("the run had no time left for them");

  const runPath = sessionAgentPaths.run;
  const api: SessionRunHostDeps["api"] = {
    report: (session, runId, events, delivered, signal) => callPlatform<SessionAgentRunReport>(fetchJson, "Reporting an agent's run", { method: "POST", path: `${runPath(session, runId)}/events`, body: { events, delivered }, signal }),
    finish: (session, runId, end, signal) => callPlatform(fetchJson, "Finishing an agent's run", { method: "POST", path: `${runPath(session, runId)}/finish`, body: end, signal }),
    review: (session, runId, signal) => callPlatform(fetchJson, "Checking an agent's run", { method: "POST", path: `${runPath(session, runId)}/review`, body: {}, signal }),
  };
  const { runtime, end } = timedRuntime(runtimeId, workMs);
  try {
    return await runDueSessionAgents(agents, {
      async start(agentRef) {
        const { brief } = await callPlatform<{ brief: SessionRunBrief }>(fetchJson, "Starting an agent's run", { method: "POST", path: sessionAgentPaths.runs(sessionId), body: { agentRef, runtime: { id: runtime.id } } });
        const { over } = hostSessionRun({
          brief, runtime, api, onFault,
          complete: (body, signal) => callPlatform(fetchJson, "The model gateway", { method: "POST", path: completionsPath, body, signal }),
          canvas: createCanvasToolHttpClient({ fetchJson, path: brief.canvasTool.path }),
          onStored: () => undefined,
          saveWithinMs: SAVE_WITHIN_MS,
        });
        return { runId: brief.runId, over };
      },
      read: async (runId) => (await callPlatform<{ run: { status: string; error: string | null } }>(fetchJson, "Reading an agent's run", { method: "GET", path: runPath(sessionId, runId) })).run,
    });
  } finally {
    end();
  }
}
