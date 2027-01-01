/** What the session-agent run use cases need from storage. The Drizzle implementation is `infrastructure/repositories/SessionAgentRunRepository.ts`. */
import type { CheckInput, CheckOutput, RunInput, RunOutput, RunRow, RunRowStatus, SessionRunRow, StepInput } from './sessionAgentRunModel';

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
  list(tenantId: number, sessionObjectId: string, limit: number): Promise<SessionRunRow[]>;
  /** Every row under these runs, oldest first. */
  children(tenantId: number, runIds: readonly number[]): Promise<RunRow[]>;
  /** Move a run on, only while it is in one of `from`. Null when it was not: somebody else moved it. */
  move(tenantId: number, runId: number, from: readonly RunRowStatus[], to: RunRowStatus, patch: { output?: RunOutput; error?: string | null }, now: Date): Promise<SessionRunRow | null>;
  /** Record that the run is alive. */
  touch(tenantId: number, runId: number, now: Date): Promise<void>;
  saveOutput(tenantId: number, runId: number, output: RunOutput, now: Date): Promise<void>;
  countSteps(tenantId: number, runId: number): Promise<number>;
  /** Store steps; one already stored under its `eventId` is left as it is. */
  addSteps(tenantId: number, runId: number, steps: ReadonlyArray<{ input: StepInput; ok: boolean }>, now: Date): Promise<void>;
  saveCheck(tenantId: number, checkId: number, status: RunRowStatus, output: CheckOutput, now: Date): Promise<void>;
  addControl(tenantId: number, runId: number, input: { message: string; sentBy: string }, now: Date): Promise<number>;
  /** Mark messages the host says it has given the agent. */
  acknowledgeControls(tenantId: number, runId: number, ids: readonly number[], now: Date): Promise<void>;
  objects(sessionId: string, ids: readonly string[]): Promise<ReviewedObject[]>;
}
