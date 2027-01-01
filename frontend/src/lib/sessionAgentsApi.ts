/**
 * Client for the agents of a creation session: what each may do there, its runs, and what waits for a person
 * (api `presentation/routes/sessionAgentRoutes.ts`, `sessionAgentRunRoutes.ts`, and `GET /api/approvals?sessionId=`).
 *
 * A run executes in the browser that started it. That host reports through `report` (at least every few minutes, with no events
 * if there are none) and ends with `finish`; every canvas call it makes carries the brief's `canvasTool.agent`.
 * Approvals listed here are decided with the approvals client, like any other.
 */
import type { CanvasAgentToolKey } from '@builderforce/creation-canvas-contract';
import { apiRequest } from './apiClient';

export type SessionAgentKind = 'builtin' | 'manifest' | 'workforce' | 'registered';
/** `ask`: it reads the object, and every change waits for a person. */
export type ObjectAccessLevel = 'read' | 'edit' | 'ask';

export interface SessionAgentAccess {
  /** By object id (lowercase). */
  objects: Record<string, ObjectAccessLevel>;
  /** Every object not named above, and objects the agent would add. `none`: it cannot see them. */
  default: 'none' | ObjectAccessLevel;
  /** Canvas tools that always wait for a person. Only tools that change the board. */
  askFirst: CanvasAgentToolKey[];
}

export interface AcceptanceCriterion { id: string; text: string }

export interface SessionAgent {
  id: string;
  agentKind: SessionAgentKind;
  /** `seat:<domain>`, `manifest:<id>`, or the agent's own id. */
  agentRef: string;
  name: string | null;
  instructions: string;
  model: string | null;
  /** Null: what is stored cannot be read, and the agent may do nothing until it is saved again. */
  access: SessionAgentAccess | null;
  acceptance: AcceptanceCriterion[];
  savedBy: string | null;
  updatedAt: string;
}

/** A field left out keeps what is stored. */
export interface SaveSessionAgent {
  agentKind: SessionAgentKind;
  agentRef: string;
  name?: string | null;
  instructions?: string;
  model?: string | null;
  access?: SessionAgentAccess;
  acceptance?: AcceptanceCriterion[];
}

export type RunVerdict = 'passed' | 'failed' | 'not_checked';
/** Why a review judged nothing. */
export type ReviewProblem = 'worker_model_unknown' | 'no_evidence' | 'same_model' | 'reviewer_unavailable';

export interface SessionAgentRunCheck {
  criterionId: string;
  text: string;
  verdict: RunVerdict;
  reason: string | null;
  /** Ids of the run's steps that back the verdict. */
  evidence: number[];
}

export interface SessionAgentRun {
  id: number;
  sessionId: string;
  agentRef: string;
  agentName: string | null;
  /** `unresponsive`: still open, but its runtime has stopped reporting. */
  status: 'running' | 'unresponsive' | 'succeeded' | 'failed' | 'cancelled';
  startedBy: string;
  startedAt: string | null;
  finishedAt: string | null;
  summary: string | null;
  error: string | null;
  models: string[];
  review: { at: string; model: string | null; problem: ReviewProblem | null } | null;
  checks: SessionAgentRunCheck[];
}

/** What a host may report; only `evidence` and `check` can back a verdict. */
export type HostStepType = 'note' | 'step' | 'evidence' | 'check';

export interface SessionAgentRunStep {
  id: number;
  at: string;
  /** `canvas` and `object` are written by the server. */
  type: HostStepType | 'canvas' | 'object';
  title: string;
  detail: string | null;
  tool: string | null;
  objectIds: string[];
  wrote?: boolean;
  ok: boolean;
  source: 'server' | 'host';
  evidence: boolean;
}

export interface SessionAgentRunDetail extends SessionAgentRun { steps: SessionAgentRunStep[] }

/** What the runtime is given to run. */
export interface SessionAgentBrief {
  runId: number;
  sessionId: string;
  projectId: number | null;
  agent: { ref: string; kind: SessionAgentKind; name: string };
  model: string | null;
  instructions: string;
  tools: CanvasAgentToolKey[];
  access: SessionAgentAccess;
  acceptance: AcceptanceCriterion[];
  /** Send `agent` exactly as it is with every canvas call, or the call is not checked and recorded as this run's. */
  canvasTool: { path: string; agent: { id: string; name: string; runId: number } };
  prompt: string;
}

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
  status: 'running' | 'succeeded' | 'failed' | 'cancelled';
  /** False: the events were not stored (the run is over, or holds as many as it keeps). */
  accepted: boolean;
  /** Messages for the agent. Each is repeated until a later report lists its id as delivered. */
  controls: Array<{ id: number; message: string }>;
}

export interface SessionApproval {
  id: string;
  source: 'canvas' | 'cloud_run';
  kind: string;
  actionType: string;
  description: string;
  status: 'pending';
  agentRef: string | null;
  agentName: string | null;
  createdAt: string;
  expiresAt: string | null;
  executionId: number | null;
  taskId: number | null;
  projectId: number | null;
  canvasEdit: { tool: string; args: Record<string, unknown>; objectIds: string[]; creates: boolean; runId: number | null } | null;
}

const sessionPath = (sessionId: string) => `/api/creation-sessions/${encodeURIComponent(sessionId)}`;
const runPath = (sessionId: string, runId: number) => `${sessionPath(sessionId)}/agent-runs/${runId}`;
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });

export const sessionAgentsApi = {
  list: async (sessionId: string): Promise<SessionAgent[]> =>
    (await apiRequest<{ agents: SessionAgent[] }>(`${sessionPath(sessionId)}/agents`)).agents,
  save: async (sessionId: string, agent: SaveSessionAgent): Promise<SessionAgent> =>
    (await apiRequest<{ agent: SessionAgent }>(`${sessionPath(sessionId)}/agents`, { method: 'PUT', body: JSON.stringify(agent) })).agent,
  remove: async (sessionId: string, agentRef: string): Promise<void> => {
    await apiRequest(`${sessionPath(sessionId)}/agents?agentRef=${encodeURIComponent(agentRef)}`, { method: 'DELETE' });
  },
  /** What waits for a person in this session: its agents' changes, and the cloud runs of its projects. */
  approvals: async (sessionId: string): Promise<SessionApproval[]> =>
    (await apiRequest<{ approvals: SessionApproval[] }>(`/api/approvals?sessionId=${encodeURIComponent(sessionId)}`)).approvals,
};

export const sessionAgentRunsApi = {
  /** 409 is an expected answer (`runtime_unavailable`, `already_running`, `no_instructions` …): the panel words it by its code. */
  start: (sessionId: string, agentRef: string, runtime?: { id: string }): Promise<{ run: SessionAgentRun; brief: SessionAgentBrief }> =>
    apiRequest(`${sessionPath(sessionId)}/agent-runs`, { ...post({ agentRef, ...(runtime ? { runtime } : {}) }), expectedErrors: [409] }),
  list: async (sessionId: string): Promise<SessionAgentRun[]> =>
    (await apiRequest<{ runs: SessionAgentRun[] }>(`${sessionPath(sessionId)}/agent-runs`)).runs,
  get: async (sessionId: string, runId: number): Promise<SessionAgentRunDetail> =>
    (await apiRequest<{ run: SessionAgentRunDetail }>(runPath(sessionId, runId))).run,
  report: (sessionId: string, runId: number, events: SessionAgentRunEvent[], delivered: number[] = []): Promise<SessionAgentRunReport> =>
    apiRequest(`${runPath(sessionId, runId)}/events`, post({ events, delivered })),
  /** `models`: every model that did the work. Without one the review cannot use a different model, so it checks nothing. */
  finish: async (sessionId: string, runId: number, end: { outcome: 'succeeded' | 'failed'; models: string[]; summary?: string; error?: string }): Promise<SessionAgentRunDetail> =>
    (await apiRequest<{ run: SessionAgentRunDetail }>(`${runPath(sessionId, runId)}/finish`, { ...post(end), expectedErrors: [409] })).run,
  cancel: async (sessionId: string, runId: number): Promise<SessionAgentRunDetail> =>
    (await apiRequest<{ run: SessionAgentRunDetail }>(`${runPath(sessionId, runId)}/control`, { ...post({ action: 'cancel' }), expectedErrors: [409] })).run,
  /** Queued for the agent, not heard by it yet: it is delivered with the runtime's next report. */
  steer: async (sessionId: string, runId: number, message: string): Promise<{ id: number; message: string }> =>
    (await apiRequest<{ control: { id: number; message: string } }>(`${runPath(sessionId, runId)}/control`, { ...post({ action: 'steer', message }), expectedErrors: [409] })).control,
  review: async (sessionId: string, runId: number): Promise<SessionAgentRunDetail> =>
    (await apiRequest<{ run: SessionAgentRunDetail }>(`${runPath(sessionId, runId)}/review`, { ...post({}), expectedErrors: [409] })).run,
};
