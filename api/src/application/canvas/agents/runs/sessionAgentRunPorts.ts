/** What the session-agent run use cases need from storage. The Drizzle implementation is `infrastructure/repositories/SessionAgentRunRepository.ts`. */
import type { CheckInput, CheckOutput, ControlInput, ReviewedOutput, RunInput, RunOutput, RunRow, RunRowStatus, SessionRunRow, SessionRunSummaryRow, StepInput, StepType } from './sessionAgentRunModel';

/** A board object as it stands, for a reviewer to read. */
export interface ReviewedObject {
  id: string;
  kind: string;
  content: unknown;
}

export interface SessionAgentRunStore {
  /** Start a run with its criteria. Null when the agent already has one running in the session (the database decides, so two starts cannot both win). */
  start(tenantId: number, sessionObjectId: string, input: RunInput, checks: readonly CheckInput[], now: Date): Promise<SessionRunRow | null>;
  /** Close the agent's runs that have not reported since `before`, so they do not hold its place. */
  failSilent(tenantId: number, sessionObjectId: string, agentRef: string, before: Date, error: string, now: Date): Promise<void>;
  find(tenantId: number, runId: number): Promise<SessionRunRow | null>;
  /** The session's runs, newest first. */
  list(tenantId: number, sessionObjectId: string, limit: number): Promise<SessionRunSummaryRow[]>;
  /** The criteria of all these runs of the session, and only the steps they cite, each without its `detail`. Enough for `toRunView`. */
  checksWithEvidence(tenantId: number, sessionObjectId: string, runIds: readonly number[]): Promise<RunRow[]>;
  /** The messages the host has not yet said it delivered, oldest first; a long queue comes in parts as they are acknowledged. */
  queuedControls(tenantId: number, runId: number): Promise<Array<{ id: number; input: ControlInput }>>;
  /** One run's criteria and its newest steps (`RUN_STEPS_READ_MAX`), each oldest first, with everything in them. */
  children(tenantId: number, runId: number): Promise<RunRow[]>;
  /** Move a run on, only while it is in one of `from`. Null when it was not: somebody else moved it. */
  move(tenantId: number, runId: number, from: readonly RunRowStatus[], to: RunRowStatus, patch: { output?: RunOutput; error?: string | null }, now: Date): Promise<SessionRunRow | null>;
  /** Record that the run is alive. */
  touch(tenantId: number, runId: number, now: Date): Promise<void>;
  /** Store a review with its verdicts and remove the objects read back before it: all of it, or nothing when a review with a later `at` is stored. */
  saveReview(tenantId: number, runId: number, output: ReviewedOutput, checks: ReadonlyArray<{ checkId: number; status: RunRowStatus; output: CheckOutput }>, now: Date): Promise<void>;
  /** The run's steps, or only those of `types`. */
  countSteps(tenantId: number, runId: number, types?: readonly StepType[]): Promise<number>;
  /** Store steps; one already stored under its `eventId` is left as it is. */
  addSteps(tenantId: number, runId: number, steps: ReadonlyArray<{ input: StepInput; ok: boolean }>, now: Date): Promise<void>;
  addControl(tenantId: number, runId: number, input: { message: string; sentBy: string }, now: Date): Promise<number>;
  /** Mark messages the host says it has given the agent. */
  acknowledgeControls(tenantId: number, runId: number, ids: readonly number[], now: Date): Promise<void>;
  /** Take back the messages the host has not said it delivered: the run was cancelled, so nobody will. They end as cancelled. */
  withdrawControls(tenantId: number, runId: number, now: Date): Promise<void>;
  objects(sessionId: string, ids: readonly string[]): Promise<ReviewedObject[]>;
}
