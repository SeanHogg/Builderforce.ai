/** A `SessionAgentRunStore` in memory, with the two rules the database enforces: one active run per agent, one row per event. */
import { agentRefSpellings, canonicalAgentRef } from '../../builtinAgentSpelling';
import { CHECK_KIND, CONTROL_KIND, RUN_KIND, RUN_STEPS_READ_MAX, STEP_KIND, type CheckOutput, type ControlInput, type RunInput, type RunOutput, type RunRow, type SessionRunRow, type StepInput } from '../sessionAgentRunModel';
import type { ReviewedObject, SessionAgentRunStore } from '../sessionAgentRunPorts';

export interface MemoryRunStore extends SessionAgentRunStore {
  rows: RunRow[];
  board: ReviewedObject[];
}

export function memoryRunStore(): MemoryRunStore {
  const rows: RunRow[] = [];
  const board: ReviewedObject[] = [];
  const tenants = new Map<number, number>();
  const boards = new Map<number, string>();
  let lastId = 0;
  const put = (tenantId: number, kind: string, parentRunId: number | null, status: string, input: unknown, now: Date): RunRow => {
    const row: RunRow = { id: ++lastId, kind, parentRunId, status, startedAt: now, finishedAt: null, updatedAt: now, error: null, input, output: null };
    rows.push(row);
    tenants.set(row.id, tenantId);
    return row;
  };
  const own = (tenantId: number, id: number, kind: string) => rows.find((row) => row.id === id && row.kind === kind && tenants.get(id) === tenantId);
  const copy = (row: RunRow) => ({ ...row }) as SessionRunRow;
  const runsOf = (tenantId: number, objectId: string) => rows.filter((row) => row.kind === RUN_KIND && tenants.get(row.id) === tenantId && boards.get(row.id) === objectId);
  const runningOf = (tenantId: number, objectId: string, agentRef: string) => runsOf(tenantId, objectId)
    .filter((row) => row.status === 'running' && agentRefSpellings(tenantId, agentRef).includes((row.input as RunInput).agentRef));

  return {
    rows,
    board,
    async start(tenantId, objectId, input, checks, now) {
      if (runningOf(tenantId, objectId, input.agentRef).length > 0) return null;
      const run = put(tenantId, RUN_KIND, null, 'running', { ...input, agentRef: canonicalAgentRef(tenantId, input.agentRef) }, now);
      boards.set(run.id, objectId);
      for (const check of checks) put(tenantId, CHECK_KIND, run.id, 'queued', check, now);
      return copy(run);
    },
    async failSilent(tenantId, objectId, agentRef, before, error, now) {
      for (const row of runningOf(tenantId, objectId, agentRef)) {
        if (row.updatedAt < before) Object.assign(row, { status: 'failed', error, finishedAt: now });
      }
    },
    async find(tenantId, runId) {
      const row = own(tenantId, runId, RUN_KIND);
      return row ? copy(row) : null;
    },
    async list(tenantId, objectId, limit) {
      return runsOf(tenantId, objectId).reverse().slice(0, limit).map(copy);
    },
    async checksWithEvidence(tenantId, _objectId, runIds) {
      const under = rows.filter((row) => row.parentRunId !== null && runIds.includes(row.parentRunId) && tenants.get(row.id) === tenantId);
      const checks = under.filter((row) => row.kind === CHECK_KIND);
      const cited = new Set(checks.flatMap((row) => (row.output as CheckOutput | null)?.evidence ?? []));
      const steps = under.filter((row) => row.kind === STEP_KIND && cited.has(row.id));
      return [...checks.map(copy), ...steps.map((row) => {
        const { detail: _detail, ...input } = row.input as StepInput;
        return { ...row, input };
      })];
    },
    async queuedControls(tenantId, runId) {
      return rows.filter((row) => row.parentRunId === runId && row.kind === CONTROL_KIND && row.status === 'queued' && tenants.get(row.id) === tenantId)
        .map((row) => ({ id: row.id, input: row.input as ControlInput }));
    },
    async children(tenantId, runId) {
      const under = (kind: string) => rows.filter((row) => row.parentRunId === runId && row.kind === kind && tenants.get(row.id) === tenantId);
      return [...under(CHECK_KIND), ...under(STEP_KIND).slice(-RUN_STEPS_READ_MAX)].map(copy);
    },
    async move(tenantId, runId, from, to, patch, now) {
      const row = own(tenantId, runId, RUN_KIND);
      if (!row || !(from as readonly string[]).includes(row.status)) return null;
      Object.assign(row, { status: to, updatedAt: now, finishedAt: now }, patch);
      return copy(row);
    },
    async touch(tenantId, runId, now) {
      const row = own(tenantId, runId, RUN_KIND);
      if (row?.status === 'running') row.updatedAt = now;
    },
    async saveReview(tenantId, runId, output, checks, now) {
      const run = own(tenantId, runId, RUN_KIND)!;
      if (((run.output as RunOutput | null)?.review?.at ?? '') > output.review.at) return;
      Object.assign(run, { output, updatedAt: now });
      for (const check of checks) Object.assign(own(tenantId, check.checkId, CHECK_KIND)!, { status: check.status, output: check.output, updatedAt: now });
      const gone = new Set(rows.filter((row) => row.parentRunId === runId && row.kind === STEP_KIND && (row.input as StepInput).type === 'object'
        && row.startedAt! < new Date(output.review.at)));
      rows.splice(0, rows.length, ...rows.filter((row) => !gone.has(row)));
    },
    async countSteps(_tenantId, runId, types) {
      return rows.filter((row) => row.parentRunId === runId && row.kind === STEP_KIND && (!types || types.includes((row.input as StepInput).type))).length;
    },
    async addSteps(tenantId, runId, steps, now) {
      for (const { input, ok } of steps) {
        const stored = rows.some((row) => row.parentRunId === runId && row.kind === STEP_KIND && (row.input as StepInput).eventId === input.eventId);
        if (!stored) put(tenantId, STEP_KIND, runId, ok ? 'succeeded' : 'failed', input, now);
      }
    },
    async addControl(tenantId, runId, input, now) {
      return put(tenantId, CONTROL_KIND, runId, 'queued', input, now).id;
    },
    async acknowledgeControls(tenantId, runId, ids, now) {
      for (const id of ids) {
        const row = own(tenantId, id, CONTROL_KIND);
        if (row?.parentRunId === runId) Object.assign(row, { status: 'succeeded', finishedAt: now });
      }
    },
    async withdrawControls(tenantId, runId, now) {
      for (const row of rows) {
        if (row.parentRunId === runId && row.kind === CONTROL_KIND && row.status === 'queued' && tenants.get(row.id) === tenantId) Object.assign(row, { status: 'cancelled', finishedAt: now });
      }
    },
    async objects(_sessionId, ids) {
      return board.filter((object) => ids.includes(object.id));
    },
  };
}
