/**
 * World replay — the tool calls of the runs `runs.ts` replays. The calls are in the run-telemetry database and name no
 * project, so the project's runs are found first and their calls read by run: one read each, whatever the page holds.
 *
 * Access: a call is its run's, under the same rule. A call carries its tool and, for a file tool, the path it worked on;
 * its other arguments and its result never leave this module.
 *
 * Retention: a call's arguments are blanked first (its path goes with them), then whole days are folded to daily tallies
 * (`toolAuditRollup.ts`). Before that fold, {@link toolRetention} summarises days.
 */
import { and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { fileToolKind, fileToolPath, type FileToolKind } from '@builderforce/agent-tools';
import type { ProtocolBody, WorldReplayDay } from '@builderforce/agent-world/replay-page';
import { executions, tasks, toolAuditDaily, toolAuditEvents } from '../../../infrastructure/database/schema';
import { scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { parseJsonOr } from '../../../domain/shared/json';
import { DAY_MS, MINUTE_MS } from '../../../domain/shared/time';
import { TOOL_AUDIT_REDACT_AFTER_DAYS, TOOL_AUDIT_ROLLUP_AFTER_DAYS } from '../../maintenance/toolAuditRollup';
import { liveExecution } from '../../rehearsal/executionMode';
import { runTelemetryDatabase } from '../../shared/runTelemetryDatabase';
import { actorWorldId, nameActors, runActor } from '../replayActors';
import { inWindow, instantOf, instantSql, msOf, timestampSql } from '../replayKeyset';
import type { ReplayContext, ReplayLane, SourceRetention } from '../replayModel';
import { atWorkBetween, readableTaskSql, runEndSql } from './runs';

/** How many runs one read follows. Past it, the read stops where the next run begins and the page after goes on from there. */
export const REPLAY_RUN_LIMIT = 1000;
/** A run's last calls may be written just after its end is. */
const TRAILING_MS = 5 * MINUTE_MS;
/** Arguments longer than this are not read for a path: a whole file's contents may be in them. */
const PATH_ARGS_LIMIT = 8192;
/** How many (day, agent, tool) tallies one range returns. */
const SUMMARY_LIMIT = 5000;

/** The audit log also records model calls, thinking and lifecycle notes; these are the rows that are an agent using a tool. */
const TOOL_CATEGORIES = ['tool', 'code_edit'];
const isToolCall = (category: typeof toolAuditEvents.category | typeof toolAuditDaily.category) => or(isNull(category), inArray(category, TOOL_CATEGORIES));

/**
 * The tallies that are calls of runs, so that the agent's runs say whose they are; one that counts no run at all is left out.
 * Moving a ticket to Done opens its pull request in the agent's name with no run (`taskFinalize.ts`), for any project, and a
 * tally mixes those with the ones runs opened. A run opens its pull request once, so that tool counts its runs, not its calls.
 */
const RUNLESS_TOOL = 'pr_opened';
const isOfRuns = sql`${toolAuditDaily.distinctExecutions} > 0`;
const eventCount = sql<number>`sum(${toolAuditDaily.events})::int`;
const runCount = sql<number>`sum(${toolAuditDaily.distinctExecutions})::int`;

const FILE_CHANGE: Readonly<Partial<Record<FileToolKind, 'edit' | 'delete'>>> = { create: 'edit', edit: 'edit', delete: 'delete' };

/** What a call did, in the World: the call, and the file it wrote. */
export function toolBodies(agentId: string, tool: string, args: string | null): ProtocolBody[] {
  const kind = fileToolKind(tool);
  const path = kind && fileToolPath(parseJsonOr<unknown>(args, null));
  const change = kind && FILE_CHANGE[kind];
  return [
    { type: 'agent.tool', agentId, tool, phase: 'end', ...(path ? { path } : {}) },
    ...(path && change ? [{ type: 'file.changed', agentId, tool, path, change } as const] : []),
  ];
}

export const toolCalls: ReplayLane = {
  source: 'tools', idType: 'integer',
  open: (access) => access.projectId !== null,
  async read({ db, access }, window) {
    const runs = await db
      .select({ id: executions.id, startedAt: instantSql(executions.startedAt), cloudAgentRef: executions.cloudAgentRef, agentHostId: executions.agentHostId })
      .from(executions)
      .innerJoin(tasks, eq(tasks.id, executions.taskId))
      .where(scopedToTenant(
        executions, access.tenantId, liveExecution(), readableTaskSql(access),
        atWorkBetween(instantOf(msOf(window.at) - TRAILING_MS), window.to),
      ))
      .orderBy(asc(executions.startedAt), asc(executions.id))
      .limit(REPLAY_RUN_LIMIT + 1);
    // The run past the limit has no call before it began, so everything earlier is complete. If that is not after the
    // window's own start, waiting would never get past it: the runs that fit are read and the gap is reported.
    const next = runs[REPLAY_RUN_LIMIT]?.startedAt;
    const cut = next !== undefined && next > window.at ? next : undefined;
    const followed = new Map(runs.slice(0, REPLAY_RUN_LIMIT).map((run) => [run.id, run]));
    if (!followed.size) return { records: [] };
    const calls = await runTelemetryDatabase(db)
      .select({
        id: toolAuditEvents.id, at: instantSql(toolAuditEvents.ts), executionId: toolAuditEvents.executionId, tool: toolAuditEvents.toolName,
        args: sql<string | null>`CASE WHEN length(${toolAuditEvents.args}) <= ${PATH_ARGS_LIMIT} THEN ${toolAuditEvents.args} END`,
      })
      .from(toolAuditEvents)
      .where(scopedToTenant(
        toolAuditEvents, access.tenantId,
        inArray(toolAuditEvents.executionId, [...followed.keys()]),
        isToolCall(toolAuditEvents.category),
        inWindow(toolAuditEvents.ts, toolAuditEvents.id, 'integer', cut ? { ...window, to: cut } : window),
      ))
      .orderBy(asc(toolAuditEvents.ts), asc(toolAuditEvents.id))
      .limit(window.limit);
    return {
      records: calls.flatMap((call) => {
        const run = call.executionId === null ? undefined : followed.get(call.executionId);
        return run ? [{ at: call.at, id: String(call.id), actor: runActor(run), bodies: (agentId: string) => toolBodies(agentId, call.tool, call.args) }] : [];
      }),
      ...(cut ? { completeBefore: cut } : {}),
      partial: next !== undefined && !cut,
    };
  },
};

/** The start of the UTC day `days` before `now`: the folds work on whole days. */
const daysBack = (now: number, days: number): number => Math.floor(now / DAY_MS) * DAY_MS - days * DAY_MS;

/**
 * The days (`day|agent`) an agent worked ONLY for this project, with when its runs were at work in each: a daily tally names
 * no project, so any other day cannot be told apart.
 */
async function daysOfThisProjectOnly({ db, access }: ReplayContext, from: number, to: number): Promise<Map<string, { from: string; to: string }>> {
  const day = sql<string>`to_char(worked.day, 'YYYY-MM-DD')`;
  const ours = sql`bool_and(${readableTaskSql(access)})`;
  const rows = await db
    .select({
      day, agent: executions.cloudAgentRef,
      from: instantSql(sql`min(greatest(${executions.startedAt}, worked.day))`),
      to: instantSql(sql`max(least(${runEndSql}, worked.day + interval '1 day' - interval '1 microsecond'))`),
    })
    .from(executions)
    .innerJoin(tasks, eq(tasks.id, executions.taskId))
    .innerJoin(sql`LATERAL generate_series(
      date_trunc('day', greatest(${executions.startedAt}, ${timestampSql(instantOf(from))})),
      least(${runEndSql}, ${timestampSql(instantOf(to - 1))}),
      interval '1 day') AS worked(day)`, sql`true`)
    .where(scopedToTenant(
      executions, access.tenantId,
      sql`${executions.cloudAgentRef} IS NOT NULL`,
      atWorkBetween(instantOf(from), instantOf(to)),
    ))
    .groupBy(sql`worked.day`, executions.cloudAgentRef)
    .having(ours);
  return new Map(rows.map((row) => [`${row.day}|${row.agent}`, { from: row.from, to: row.to }]));
}

export const toolRetention: SourceRetention = {
  detailFrom: (now) => daysBack(now, TOOL_AUDIT_ROLLUP_AFTER_DAYS),
  pathsFrom: (now) => now - TOOL_AUDIT_REDACT_AFTER_DAYS * DAY_MS,
  async summarize(context, from, to) {
    const { db, access } = context;
    const exclusive = await daysOfThisProjectOnly(context, from, to);
    if (!exclusive.size) return [];
    const agents = [...new Set([...exclusive.keys()].map((key) => key.slice(11)))];
    const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    const rows = await runTelemetryDatabase(db)
      .select({
        day: sql<string>`to_char(${toolAuditDaily.day}, 'YYYY-MM-DD')`, agent: toolAuditDaily.cloudAgentRef, tool: toolAuditDaily.toolName,
        events: eventCount, runs: runCount,
        firstAt: instantSql(sql`min(${toolAuditDaily.firstTs})`), lastAt: instantSql(sql`max(${toolAuditDaily.lastTs})`),
      })
      .from(toolAuditDaily)
      .where(scopedToTenant(
        toolAuditDaily, access.tenantId,
        inArray(toolAuditDaily.cloudAgentRef, agents),
        isToolCall(toolAuditDaily.category), isOfRuns,
        and(sql`${toolAuditDaily.day} >= ${isoDay(from)}::date`, sql`${toolAuditDaily.day} <= ${isoDay(to - 1)}::date`),
      ))
      .groupBy(toolAuditDaily.day, toolAuditDaily.cloudAgentRef, toolAuditDaily.toolName)
      .orderBy(asc(toolAuditDaily.day), asc(toolAuditDaily.cloudAgentRef), asc(toolAuditDaily.toolName))
      .limit(SUMMARY_LIMIT);
    const names = await nameActors(db, access.tenantId, agents.map((ref) => ({ kind: 'agent', ref })));
    return rows.flatMap((row): WorldReplayDay[] => {
      const atWork = exclusive.get(`${row.day}|${row.agent}`);
      if (!row.agent || !atWork) return [];
      const calls = row.tool === RUNLESS_TOOL ? row.runs : row.events;
      // Calls no run made are in the tally, so its first and last may be theirs: say when the runs were at work instead.
      const [first, last] = calls < row.events ? [atWork.from, atWork.to] : [row.firstAt, row.lastAt];
      const agentId = actorWorldId({ kind: 'agent', ref: row.agent });
      return [{ day: row.day, source: 'tools', agentId, name: names.get(agentId) ?? agentId, tool: row.tool, calls, firstAt: msOf(first), lastAt: msOf(last) }];
    });
  },
};
