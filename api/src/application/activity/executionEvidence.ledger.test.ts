/**
 * AE-20 — every run's execution evidence (dispatch, checks, review, delivery) reaches the
 * ticket through the EXISTING ledger read (`buildTicketLifecycle`), in ONE batched
 * run-scoped query however many runs and events the ticket has.
 * AE-19 — a gate decision is on the same ledger, attributed to the human who made it.
 */
import { describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

vi.mock('../shared/runTelemetryDatabase', () => ({ runTelemetryDatabase: (db: unknown) => db }));

import {
  activityLog, executions, taskStatusTransitions, tasks, ticketParticipants, ticketRoleSignoffs, toolAuditEvents,
} from '../../infrastructure/database/schema';
import { buildTicketLifecycle } from './ticketLifecycleLedger';
import {
  AUTO_RUN_APPROVAL_DECIDED_TOOL, EXECUTION_EVIDENCE_STAGE_BY_TOOL, EXECUTION_EVIDENCE_TOOLS, executionEvidenceStage,
} from './executionEvidence';

const at = (m: number) => new Date(Date.UTC(2026, 11, 1, 10, m));
const dialect = new PgDialect();

/** A db that answers each read by TABLE and records every query it was asked. */
function fakeDb(rowsByTable: Map<unknown, unknown[]>, toolRowsByCall: unknown[][]) {
  const queries: Array<{ table: unknown; where: SQL | undefined }> = [];
  let toolCall = 0;
  const db = {
    select: () => ({
      from: (table: unknown) => ({
        where: (where: SQL | undefined) => {
          queries.push({ table, where });
          const rows = table === toolAuditEvents ? toolRowsByCall[toolCall++] ?? [] : rowsByTable.get(table) ?? [];
          const p = Promise.resolve(rows);
          return Object.assign(p, { limit: () => p, orderBy: () => p });
        },
      }),
    }),
  };
  return { db: db as never, queries };
}

const TASK = {
  id: 42, projectId: 3, title: 'Ship it', key: 'BF-42', status: 'review', source: null,
  createdAt: at(0), completedAt: null,
};
const run = (id: number, m: number) => ({
  id, status: 'completed', cloudAgentRef: 'kevin', submittedBy: 'system:lane-auto', errorMessage: null,
  createdAt: at(m), startedAt: at(m), completedAt: at(m + 20),
});
const tool = (toolName: string, executionId: number, m: number) => ({
  toolName, result: `${toolName} ok`, cloudAgentRef: 'kevin', executionId, ts: at(m),
});

function ledgerFixture() {
  const rowsByTable = new Map<unknown, unknown[]>([
    [tasks, [TASK]],
    [activityLog, []],
    [taskStatusTransitions, []],
    [executions, [run(501, 5), run(502, 30)]],
    [ticketRoleSignoffs, []],
    [ticketParticipants, []],
  ]);
  const decisionRows = [
    { toolName: 'auto_run_awaiting_approval', args: JSON.stringify({ reason: 'pending_approval', lane: 'build' }), result: 'held', cloudAgentRef: 'kevin', executionId: null, ts: at(1) },
    { toolName: AUTO_RUN_APPROVAL_DECIDED_TOOL, args: JSON.stringify({ approvalId: 'appr-1', status: 'approved' }), result: 'Approval appr-1 approved by manager u-mgr; resumed as run #501.', cloudAgentRef: 'user:u-mgr', executionId: 501, ts: at(4) },
  ];
  const runScopedRows = [
    tool('runtime.dispatch', 501, 6), tool('build.result', 501, 10), tool('finish.blocked', 501, 11),
    tool('pr_ready_for_review', 501, 12), tool('pr_opened', 501, 13),
    tool('runtime.dispatch', 502, 31), tool('build.result', 502, 35), tool('run.deliverable_evidence', 502, 40),
    tool('runtime.requeue', 502, 33),
  ];
  return fakeDb(rowsByTable, [decisionRows, runScopedRows]);
}

describe('execution evidence registry', () => {
  it('classifies every evidence tool into one of the four stages and nothing else', () => {
    expect(new Set(Object.values(EXECUTION_EVIDENCE_STAGE_BY_TOOL))).toEqual(new Set(['dispatch', 'checks', 'review', 'delivery']));
    expect(executionEvidenceStage('build.result')).toBe('checks');
    expect(executionEvidenceStage('runtime.requeue')).toBeNull();
    expect(executionEvidenceStage('toString')).toBeNull();
  });
});

describe('buildTicketLifecycle — execution evidence (AE-20)', () => {
  it('returns each run\'s dispatch, checks, review and delivery events, tagged by stage and run', async () => {
    const { db } = ledgerFixture();
    const ledger = await buildTicketLifecycle(db, { tenantId: 7, taskId: 42 });
    const evidence = ledger!.events.filter((e) => e.kind === 'execution_evidence');

    expect(evidence.map((e) => [e.executionId, e.stage])).toEqual([
      [501, 'dispatch'], [501, 'checks'], [501, 'checks'], [501, 'review'], [501, 'delivery'],
      [502, 'dispatch'], [502, 'checks'], [502, 'delivery'],
    ]);
    expect(evidence.every((e) => e.source === 'tool_audit_events')).toBe(true);
    // Non-evidence run telemetry keeps its own kind.
    expect(ledger!.events.find((e) => e.detail?.startsWith('runtime.requeue'))?.kind).toBe('run_lifecycle');
  });

  it('reads all of it in ONE run-scoped query naming every run and every evidence tool — no per-event reads', async () => {
    const { db, queries } = ledgerFixture();
    await buildTicketLifecycle(db, { tenantId: 7, taskId: 42 });

    const toolQueries = queries.filter((q) => q.table === toolAuditEvents);
    // One task-keyed decision read + one run-scoped read, for 2 runs and 9 run events.
    expect(toolQueries).toHaveLength(2);
    expect(queries).toHaveLength(8);
    const runScoped = dialect.sqlToQuery(toolQueries[1]!.where!);
    expect(runScoped.params).toEqual(expect.arrayContaining([501, 502, ...EXECUTION_EVIDENCE_TOOLS]));
    expect(runScoped.sql).toContain('"execution_id" in');
  });
});

describe('buildTicketLifecycle — approval gate (AE-19)', () => {
  it('shows the hold and the human release, with the run the approval resumed', async () => {
    const { db, queries } = ledgerFixture();
    const ledger = await buildTicketLifecycle(db, { tenantId: 7, taskId: 42 });

    const hold = ledger!.events.find((e) => e.kind === 'autorun_awaiting_approval');
    const release = ledger!.events.find((e) => e.kind === 'autorun_approval_decided');
    expect(hold).toMatchObject({ actorKind: 'system', reason: 'pending_approval' });
    expect(release).toMatchObject({ actorKind: 'human', actorName: 'user:u-mgr', agentRef: null, executionId: 501 });
    expect(release!.at < ledger!.events.find((e) => e.kind === 'run_dispatched')!.at).toBe(true);
    // The decision rides the existing task-keyed decision read.
    const decisionRead = dialect.sqlToQuery(queries.filter((q) => q.table === toolAuditEvents)[0]!.where!);
    expect(decisionRead.params).toEqual(expect.arrayContaining(['task:42', AUTO_RUN_APPROVAL_DECIDED_TOOL]));
  });
});
