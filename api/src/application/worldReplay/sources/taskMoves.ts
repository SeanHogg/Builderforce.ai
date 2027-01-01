/**
 * World replay — tickets moving between lanes, by whoever moved them. A move the system made has nobody to show.
 *
 * Access: the ticket read, and a security ticket's moves only for a viewer who may see that ticket.
 */
import { asc, eq } from 'drizzle-orm';
import { tasks, taskStatusTransitions } from '../../../infrastructure/database/schema';
import { scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { memberActor } from '../replayActors';
import { inWindow, instantSql } from '../replayKeyset';
import type { ReplayLane } from '../replayModel';
import { readableTaskSql } from './runs';
import { withActor } from './withActor';

export const taskMoves: ReplayLane = {
  source: 'tasks', idType: 'integer',
  open: (access) => access.projectId !== null && access.canReadTasks,
  async read({ db, access }, window) {
    const rows = await db
      .select({
        id: taskStatusTransitions.id, at: instantSql(taskStatusTransitions.occurredAt), taskId: taskStatusTransitions.taskId,
        fromStatus: taskStatusTransitions.fromStatus, toStatus: taskStatusTransitions.toStatus,
        actorKind: taskStatusTransitions.actorKind, actorRef: taskStatusTransitions.actorRef,
      })
      .from(taskStatusTransitions)
      .innerJoin(tasks, eq(tasks.id, taskStatusTransitions.taskId))
      .where(scopedToTenant(
        taskStatusTransitions, access.tenantId,
        // The ticket may have moved project since; the move belongs to the one it was made in, and both must be this one.
        eq(taskStatusTransitions.projectId, access.projectId ?? -1), readableTaskSql(access),
        withActor(taskStatusTransitions.actorKind, taskStatusTransitions.actorRef),
        inWindow(taskStatusTransitions.occurredAt, taskStatusTransitions.id, 'integer', window),
      ))
      .orderBy(asc(taskStatusTransitions.occurredAt), asc(taskStatusTransitions.id))
      .limit(window.limit);
    return {
      records: rows.flatMap((row) => {
        const actor = memberActor(row.actorKind, row.actorRef);
        return actor ? [{
          at: row.at, id: String(row.id), actor,
          bodies: (agentId: string) => [{
            type: 'agent.tool' as const, agentId, tool: 'task.moved', phase: 'end' as const,
            label: `#${row.taskId} ${row.fromStatus ? `${row.fromStatus} → ` : ''}${row.toStatus}`,
          }],
        }] : [];
      }),
    };
  },
};
