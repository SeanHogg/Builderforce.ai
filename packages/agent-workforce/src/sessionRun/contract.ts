/**
 * What the host of a session-agent run and the API say to each other, whichever host it is: the browser tab that started the
 * run, or the container of a scheduled one. Types, constants and paths only, so a page reads them without loading the kernel.
 */
import type { CanvasAgentToolKey } from "@builderforce/creation-canvas-contract";

/** What a host may report; only `evidence` and `check` can back a verdict. */
export type HostStepType = "note" | "step" | "evidence" | "check";

export interface SessionAgentRunEvent {
  /** The host's own id: reporting an event twice stores it once. */
  eventId: string;
  type: HostStepType;
  title: string;
  detail?: string;
  tool?: string;
  objectIds?: string[];
  /** False: the step failed, or the check did not hold. */
  ok?: boolean;
}

export interface SessionAgentRunReport {
  /** Anything but `running`: stop the agent. */
  status: "running" | "succeeded" | "failed" | "cancelled";
  /** False: the events were not stored (the run is over, or holds as many as it keeps). */
  accepted: boolean;
  /** Messages for the agent. Each is repeated until a later report lists its id as delivered. */
  controls: Array<{ id: number; message: string }>;
}

/** How a host ends a run. `models`: every model that did the work; without one the review checks nothing. */
export interface SessionAgentRunEnd {
  outcome: "succeeded" | "failed";
  models: string[];
  summary?: string;
  error?: string;
}

/** The part of the API's brief a host works from. */
export interface SessionRunBrief {
  runId: number;
  sessionId: string;
  projectId: number | null;
  agent: { name: string };
  model: string | null;
  tools: CanvasAgentToolKey[];
  /** Send `agent` exactly as it is with every canvas call, or the call is not checked and recorded as this run's. */
  canvasTool: { path: string; agent: { id: string; name: string; runId: number } };
  prompt: string;
}

/** What a host reports beside the canvas calls the API writes itself. The panel words each by its key. */
export const RUN_STEP_TOOLS = {
  /** The agent's own words. */
  said: "agent.said",
  /** A person's message reached the agent. */
  message: "person.message",
  /** A person's message the agent never read: it had finished. */
  unread: "person.message_unread",
  /** The state of one of the app's services. */
  service: "runtime.service",
} as const;

/** Why a host ended a run, as codes the panel words: the app the agent worked in was stopped. */
export const RUNTIME_STOPPED = "runtime_stopped";
/** The agent used every step a run may take. */
export const STEP_LIMIT = "step_limit";
/** The API stopped taking this host's reports (its sign-in ended, or it may no longer run agents here), so the agent was stopped. */
export const REPORT_REFUSED = "report_refused";

/** The API's code for a request about a run that is already over. */
export const NOT_RUNNING = "not_running";

/** The API's code for a check of a run whose changes still wait for a person: it is checked once they are answered. */
export const CHANGES_WAITING = "changes_waiting";

/** The API's code for an agent a schedule does not start, because whoever last changed it may not run agents on the board. */
export const AUTHOR_MAY_NOT_RUN = "author_may_not_run";

/** A host's code for a start somebody cancelled while it waited for the app. It did not fail: it was called off. */
export const START_CANCELLED = "start_cancelled";

const sessionPath = (sessionId: string) => `/api/creation-sessions/${encodeURIComponent(sessionId)}`;

/** Where a session's agents and their runs are. */
export const sessionAgentPaths = {
  agents: (sessionId: string) => `${sessionPath(sessionId)}/agents`,
  runs: (sessionId: string) => `${sessionPath(sessionId)}/agent-runs`,
  run: (sessionId: string, runId: number) => `${sessionPath(sessionId)}/agent-runs/${runId}`,
};
