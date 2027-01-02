/** Who is told of what happens in a session, and of its way into the library's archive and out of it. The change itself is `sessionWork.ts`'s. */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { notify } from '../notifications/notify';
import { mapWithConcurrency } from '../runtime/boundedPool';
import { listSessionMembers, type SessionKey } from './sessionMembers';
import type { Asker } from './sessionWorkPorts';
import { worldSessionsChanged } from './worldSessionsVersion';

export interface SessionAttention {
  kind: string;
  title: string;
  body?: string;
  /** These are told whatever they watch. */
  directUserIds?: string[];
  /** So is everyone who watches all of the session. */
  allWatchers?: boolean;
}

/** Tells those who are in the session, except the person who did it. A notice belongs to the session's workspace, wherever that person works. */
export async function notifySessionMembers(db: Db, env: Env, by: Pick<Asker, 'userId'>, session: SessionKey, input: SessionAttention): Promise<void> {
  const direct = new Set(input.directUserIds ?? []);
  const members = await listSessionMembers(db, session);
  const recipients = members.filter((member) => member.userId !== by.userId && (direct.has(member.userId) || (input.allWatchers && member.watchState === 'all')));
  await Promise.all(recipients.map((member) => notify(db, env, {
    userId: member.userId, tenantId: session.tenantId, kind: input.kind, title: input.title, body: input.body ?? null, ref: `/create/${session.id}`,
  })));
}

type Archived = SessionKey & { title: string };

/** Sessions whose members are told at a time. */
const TOLD_AT_ONCE = 4;

/** After sessions of one workspace went to the archive, or came back from it: the World's ground is read anew, and those who watch each are told. */
export async function sessionArchiveChanged(db: Db, env: Env, by: Asker, sessions: readonly [Archived, ...Archived[]], archived: boolean): Promise<void> {
  await Promise.all([
    worldSessionsChanged(env, sessions[0].tenantId),
    mapWithConcurrency(sessions, TOLD_AT_ONCE, (session) => notifySessionMembers(db, env, by, session, {
      kind: archived ? 'creation.session.archived' : 'creation.session.restored', title: `${session.title} was ${archived ? 'archived' : 'restored'}`, allWatchers: true,
    })),
  ]);
}
