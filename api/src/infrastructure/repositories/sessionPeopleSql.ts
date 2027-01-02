/** Who is in some sessions of a workspace, by name: what a person is told before a merge. */
import type { SessionPerson } from '@builderforce/creation-canvas-contract';
import { asc, eq, inArray } from 'drizzle-orm';
import { SESSION_OBJECT_KIND, sessionMemberOn } from '../../application/creation/sessionMemberSql';
import type { Db } from '../database/connection';
import { memberships, objects, users } from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';

export interface SessionMember extends SessionPerson { role: string }

/** In the order they came. A session nobody is in, or of another workspace, is not in the answer. */
export async function membersOf(db: Db, tenantId: number, sessionIds: readonly string[]): Promise<Map<string, SessionMember[]>> {
  const found = new Map<string, SessionMember[]>();
  if (sessionIds.length === 0) return found;
  const rows = await db.select({ sessionId: objects.refId, id: memberships.memberRef, role: memberships.role, name: users.displayName })
    .from(objects)
    .innerJoin(memberships, sessionMemberOn())
    .leftJoin(users, eq(users.id, memberships.memberRef))
    .where(scopedToTenant(objects, tenantId, eq(objects.kind, SESSION_OBJECT_KIND), inArray(objects.refId, [...sessionIds])))
    .orderBy(asc(memberships.joinedAt), asc(memberships.id));
  for (const { sessionId, ...member } of rows) {
    const members = found.get(sessionId);
    if (members) members.push(member);
    else found.set(sessionId, [member]);
  }
  return found;
}

export const asPerson = ({ id, name }: SessionMember): SessionPerson => ({ id, name });
