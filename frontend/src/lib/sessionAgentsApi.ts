/**
 * Client for the agents of a creation session: what each may do there, its runs, and what waits for a person
 * (api `presentation/routes/sessionAgentRoutes.ts`, `sessionAgentRunRoutes.ts`, and `GET /api/approvals?sessionId=`).
 *
 * A run executes in the browser that started it, or in the container of a scheduled run. That host
 * reports through `report` (at least every few minutes, with no events if there are none) and ends with `finish`; every canvas call it makes carries the brief's `canvasTool.agent`.
 * Approvals listed here are decided with the approvals client, like any other.
 */
import { sessionAgentPaths, type HostStepType, type SessionAgentRunEnd, type SessionAgentRunEvent, type SessionAgentRunReport, type SessionRunBrief } from '@builderforce/agent-workforce/session-run/contract';
import type { CanvasAgentToolKey } from '@builderforce/creation-canvas-contract';
import { apiRequest } from './apiClient';

export type SessionAgentKind = 'builtin' | 'manifest' | 'workforce' | 'registered';
/** `none`: it cannot see the object. `ask`: it reads the object, and every change waits for a person. */
export type ObjectAccessLevel = 'none' | 'read' | 'edit' | 'ask';

export interface SessionAgentAccess {
  /** By object id (lowercase). */
  objects: Record<string, ObjectAccessLevel>;
  /** Every object not named above, and objects the agent would add. */
  default: ObjectAccessLevel;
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
  /** Write a new assignment or nothing: 409 `already_assigned` when the agent is in the session. */
  onlyIfNew?: boolean;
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
  /** How many of its changes wait for a person's answer. Undefined: the API did not say. */
  waiting?: number | undefined;
}

/** What the host of a run exchanges with the API is shared with the scheduled container run, which hosts runs too. */
export type { SessionAgentRunEvent, SessionAgentRunReport };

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
export interface SessionAgentBrief extends SessionRunBrief {
  agent: { ref: string; kind: SessionAgentKind; name: string };
  instructions: string;
  access: SessionAgentAccess;
  acceptance: AcceptanceCriterion[];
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

const { agents: agentsPath, runs: runsPath, run: runPath } = sessionAgentPaths;
const post = (body: unknown, signal?: AbortSignal) => ({ method: 'POST', body: JSON.stringify(body), ...(signal ? { signal } : {}) });

export const sessionAgentsApi = {
  list: async (sessionId: string): Promise<SessionAgent[]> =>
    (await apiRequest<{ agents: SessionAgent[] }>(agentsPath(sessionId))).agents,
  save: async (sessionId: string, agent: SaveSessionAgent): Promise<SessionAgent> =>
    (await apiRequest<{ agent: SessionAgent }>(agentsPath(sessionId), { method: 'PUT', body: JSON.stringify(agent), ...(agent.onlyIfNew ? { expectedErrors: [409] } : {}) })).agent,
  remove: async (sessionId: string, agentRef: string): Promise<void> => {
    await apiRequest(`${agentsPath(sessionId)}?agentRef=${encodeURIComponent(agentRef)}`, { method: 'DELETE' });
  },
  /** What waits for a person in this session: its agents' changes, and the cloud runs of its projects. */
  approvals: async (sessionId: string): Promise<SessionApproval[]> =>
    (await apiRequest<{ approvals: SessionApproval[] }>(`/api/approvals?sessionId=${encodeURIComponent(sessionId)}`)).approvals,
};

export const sessionAgentRunsApi = {
  /** 409 is an expected answer (`runtime_unavailable`, `already_running`, `no_instructions` …): the panel words it by its code. */
  start: (sessionId: string, agentRef: string, runtime?: { id: string }): Promise<{ run: SessionAgentRun; brief: SessionAgentBrief }> =>
    apiRequest(runsPath(sessionId), { ...post({ agentRef, ...(runtime ? { runtime } : {}) }), expectedErrors: [409] }),
  list: async (sessionId: string): Promise<SessionAgentRun[]> =>
    (await apiRequest<{ runs: SessionAgentRun[] }>(runsPath(sessionId))).runs,
  get: async (sessionId: string, runId: number): Promise<SessionAgentRunDetail> =>
    (await apiRequest<{ run: SessionAgentRunDetail }>(runPath(sessionId, runId))).run,
  /** `signal`, here and below, gives the request up once its host waits for it no longer. */
  report: (sessionId: string, runId: number, events: SessionAgentRunEvent[], delivered: number[] = [], signal?: AbortSignal): Promise<SessionAgentRunReport> =>
    apiRequest(`${runPath(sessionId, runId)}/events`, post({ events, delivered }, signal)),
  /** `models`: every model that did the work. Without one the review cannot use a different model, so it checks nothing. */
  finish: async (sessionId: string, runId: number, end: SessionAgentRunEnd, signal?: AbortSignal): Promise<SessionAgentRunDetail> =>
    (await apiRequest<{ run: SessionAgentRunDetail }>(`${runPath(sessionId, runId)}/finish`, { ...post(end, signal), expectedErrors: [409] })).run,
  cancel: async (sessionId: string, runId: number): Promise<SessionAgentRunDetail> =>
    (await apiRequest<{ run: SessionAgentRunDetail }>(`${runPath(sessionId, runId)}/control`, { ...post({ action: 'cancel' }), expectedErrors: [409] })).run,
  /** Queued for the agent, not heard by it yet: it is delivered with the runtime's next report. */
  steer: async (sessionId: string, runId: number, message: string): Promise<{ id: number; message: string }> =>
    (await apiRequest<{ control: { id: number; message: string } }>(`${runPath(sessionId, runId)}/control`, { ...post({ action: 'steer', message }), expectedErrors: [409] })).control,
  review: async (sessionId: string, runId: number, signal?: AbortSignal): Promise<SessionAgentRunDetail> =>
    (await apiRequest<{ run: SessionAgentRunDetail }>(`${runPath(sessionId, runId)}/review`, { ...post({}, signal), expectedErrors: [409] })).run,
};
