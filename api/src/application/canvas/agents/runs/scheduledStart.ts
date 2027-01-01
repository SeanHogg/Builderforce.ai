/**
 * WHOSE AGENTS A SCHEDULE RUNS. Setting an agent up takes the board's `editor` role and running one takes `runner`. A person who
 * presses Run decides on the agent in front of them; a schedule decides on none. So a scheduled run starts an agent only when
 * whoever last saved its assignment could run it themselves, or is the schedule's owner.
 */
import type { Db } from '../../../../infrastructure/database/connection';
import type { Env } from '../../../../env';
import { ConflictError } from '../../../../domain/shared/errors';
import type { AgentAssignment } from '../../../agent/agentAssignmentModel';
import { requireSessionRole } from '../../../creation/sessionAccess';
import { isScheduledRunToken } from '../../../schedule/scheduledRunSession';

/** The refusal's code. The scheduled run's host reads it as "skipped" (agent-workforce `sessionRun/contract.ts`). */
const AUTHOR_MAY_NOT_RUN = 'author_may_not_run';

/** Who starts a run, and the token the request was authenticated with. Null: a caller that holds no recorded token. */
export interface RunStarter {
  userId: string;
  tokenJti: string | null;
}

/** Throws (409, `author_may_not_run`) when this is a scheduled run and the assignment's last author may not run agents here. */
export async function assertScheduledStart(
  db: Db, env: Env, session: { tenantId: number; sessionId: string }, assignment: Pick<AgentAssignment, 'addedBy'>, starter: RunStarter,
): Promise<void> {
  const { tenantId, sessionId } = session;
  // A scheduled run is signed in as the schedule's owner. Every save of an assignment names its author (`addedBy`).
  const author = assignment.addedBy;
  if (author === starter.userId || !starter.tokenJti) return;
  if (!(await isScheduledRunToken(db, { tenantId, userId: starter.userId, jti: starter.tokenJti }))) return;
  if (author && await requireSessionRole(db, sessionId, tenantId, author, 'runner', env)) return;
  throw Object.assign(new ConflictError('last changed by someone who may not run agents here; a person who may has to save it again'), { code: AUTHOR_MAY_NOT_RUN });
}
