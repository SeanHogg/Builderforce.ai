import { eq } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { tasks, swimlanes } from '../../infrastructure/database/schema';
import { scopedToSegment, scopedToTenant } from '../../infrastructure/database/tenantScope';
import { recordActivity, type ActorIdentity } from '../activity/activityLog';
import { findCanonicalBoard } from '../swimlane/canonicalBoard';
import { TicketParticipantsService } from './ticketParticipants';

type Lane = { key: string; isTerminal: boolean };
type RoleSlot = { stageKey: string | null; roleName: string; required: boolean };

/** The managed advance and the explicit audit action use the same event contract. */
export async function recordTicketHandoff(env: Env, db: Db, input: {
  tenantId: number;
  segmentId?: string;
  projectId: number;
  taskId: number;
  actor: ActorIdentity;
  fromLane: string;
  toLane: Lane;
  manifest: readonly RoleSlot[];
}): Promise<void> {
  const { tenantId, segmentId, projectId, taskId, actor, fromLane, toLane, manifest } = input;
  const roles = manifest.filter((slot) => slot.required && slot.stageKey === toLane.key).map((slot) => slot.roleName);
  await recordActivity(env, db, {
    tenantId,
    ...(segmentId ? { segmentId } : {}),
    projectId,
    actor,
    verb: 'ticket.handoff',
    targetType: 'task',
    targetId: String(taskId),
    targetLabel: `#${taskId}`,
    summary: `Ticket #${taskId} handed off from '${fromLane}' to '${toLane.key}'`.slice(0, 300),
    metadata: { fromLane, toLane: toLane.key, toRole: roles.join('/') || null, terminal: toLane.isTerminal },
  });
}

export async function recordExplicitTicketHandoff(env: Env, db: Db, input: {
  tenantId: number;
  segmentId?: string;
  taskId: number;
  actor: ActorIdentity;
  fromLane: string;
  toLane: string;
}): Promise<{ ok: true } | { ok: false; status: 400 | 404; error: string }> {
  const taskId = eq(tasks.id, input.taskId);
  const [task] = await db.select({ projectId: tasks.projectId }).from(tasks).where(input.segmentId
    ? scopedToSegment(tasks, input.tenantId, input.segmentId, taskId)
    : scopedToTenant(tasks, input.tenantId, taskId)).limit(1);
  if (!task?.projectId) return { ok: false, status: 404, error: 'task not found' };

  const board = await findCanonicalBoard(db, task.projectId, input.tenantId);
  if (!board) return { ok: false, status: 404, error: 'task board not found' };

  const lanes = await db.select({ key: swimlanes.key, isTerminal: swimlanes.isTerminal })
    .from(swimlanes).where(eq(swimlanes.boardId, board.id));
  const toLane = lanes.find((lane) => lane.key === input.toLane);
  if (!toLane || input.fromLane === input.toLane || !lanes.some((lane) => lane.key === input.fromLane)) {
    return { ok: false, status: 400, error: 'handoff requires two distinct lanes on the task board' };
  }

  const manifest = await new TicketParticipantsService(db).listParticipants(env, input.tenantId, input.taskId);
  await recordTicketHandoff(env, db, { ...input, projectId: task.projectId, toLane, manifest });
  return { ok: true };
}
