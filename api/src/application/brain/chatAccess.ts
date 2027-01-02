/**
 * chatAccess — the SINGLE source of truth for "may this caller reach this Brain
 * chat?". Both {@link BrainService} (read/post) and {@link ChatTicketService}
 * (tickets / agents / members / consolidate) delegate here so the access rules
 * live ONCE (DRY). Before this was extracted the two services carried divergent
 * guards: BrainService accepted team group chats + shared-visibility teammates,
 * while ChatTicketService silently required brainstorm-origin AND ownership — so
 * opening a team chat, or a teammate opening a SHARED brainstorm chat, rendered
 * fine but 404'd ("Chat not found") on its tickets/agents/members.
 *
 * A Brain chat is global to its (tenant, project); access depends on VISIBILITY:
 *   • gateway/MCP callers (userId === null) → tenant-wide access (matches brain.*).
 *   • owner                                 → always.
 *   • 'shared' (default)                    → any teammate in the tenant.
 *   • 'locked'                              → owner or an active member; a pending
 *                                             email-invite for this user is lazily
 *                                             converted first so a deep-link works.
 *
 * Owner-only ADMIN (rename/archive/lock) is a STRICTER gate and stays in
 * BrainService.verifyChatOwnership — this module is the shared-ACCESS gate only.
 */
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { brainChats, chatMembers, users } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import { bumpChatStructure } from './chatCacheVersions';

export const BRAIN_ORIGIN = 'brainstorm';
/** The always-there team GROUP chat (migration 0294): reuses the whole Brain chat
 *  stack, one per (tenant, projectId), projectId NULL = tenant-wide. */
export const TEAM_ORIGIN = 'team';
/** The AI Manager's accountability chat (migration 0376): one per (tenant, project),
 *  where a person asks the manager what the team got done and why not more. Same
 *  singleton shape as the team chat, and reachable through the same endpoints — the
 *  manager answers via the ordinary addressed-agent reply loop. */
export const MANAGER_ORIGIN = 'manager';
/** Origins reachable through the shared chat access/message endpoints. */
export const ACCESSIBLE_ORIGINS = [BRAIN_ORIGIN, TEAM_ORIGIN, MANAGER_ORIGIN] as const;

/**
 * Activate any pending chat-member invites whose `invited_email` matches this
 * user's address — the auto-conversion that mirrors tenant_invitations. Single
 * bounded UPDATE keyed on the indexed lower(invited_email); a no-op (0 rows) when
 * the user has no pending invites. Returns the chat ids that just converted.
 *
 * The address is a subquery, not a prior read: this runs on every chat list and
 * access check, and one statement is one round trip where read-then-update was
 * two. A user with no address compares against NULL and matches nothing.
 */
export async function syncPendingMemberships(db: Db, tenantId: number, userId: string): Promise<number[]> {
  const rows = await db
    .update(chatMembers)
    .set({ userId, status: 'active', invitedEmail: null, updatedAt: new Date() })
    .where(and(
      eq(chatMembers.tenantId, tenantId),
      isNull(chatMembers.userId),
      eq(chatMembers.status, 'pending'),
      sql`lower(${chatMembers.invitedEmail}) = (select lower(${users.email}) from ${users} where ${users.id} = ${userId})`,
    ))
    .returning({ chatId: chatMembers.chatId });
  // A pending invite just became membership: the roster and the locked-chat verdict moved.
  await Promise.all(rows.map((r) => bumpChatStructure(r.chatId)));
  return rows.map((r) => r.chatId);
}

/** Asked for in a person's place: what every teammate reaches, for what several people read together. */
export const EVERY_TEAMMATE: unique symbol = Symbol('every teammate');
export type ChatReader = string | typeof EVERY_TEAMMATE;

/** A chat this person reaches without being invited: their own, or a shared one, which any teammate reaches. */
const opensUninvited = ({ ownerId, visibility }: { ownerId: string | null; visibility: string }, userId: ChatReader): boolean =>
  ownerId === userId || visibility !== 'locked';

/**
 * Of these chats, the ones the person may access: the rule of {@link resolveChatAccess}, asked about all of them at once, so it takes
 * as many questions for a hundred chats as for one.
 */
export async function reachableChats(
  db: Db,
  { chatIds, tenantId, userId }: { chatIds: readonly number[]; tenantId: number; userId: ChatReader },
): Promise<Set<number>> {
  if (chatIds.length === 0) return new Set();
  const chats = await db
    .select({ id: brainChats.id, ownerId: brainChats.userId, visibility: brainChats.visibility })
    .from(brainChats)
    .where(and(
      inArray(brainChats.id, [...chatIds]),
      eq(brainChats.tenantId, tenantId),
      inArray(brainChats.origin, ACCESSIBLE_ORIGINS as unknown as string[]),
    ));
  const reached = new Set(chats.filter((chat) => opensUninvited(chat, userId)).map(({ id }) => id));
  if (userId === EVERY_TEAMMATE) return reached;
  /** Adds the locked ones the person is a member of; whether that is all of them. */
  const addJoined = async (): Promise<boolean> => {
    const locked = chats.map(({ id }) => id).filter((id) => !reached.has(id));
    if (locked.length === 0) return true;
    const joined = await db.select({ chatId: chatMembers.chatId }).from(chatMembers).where(and(
      inArray(chatMembers.chatId, locked),
      eq(chatMembers.tenantId, tenantId),
      eq(chatMembers.userId, userId),
      eq(chatMembers.status, 'active'),
    ));
    for (const { chatId } of joined) reached.add(chatId);
    return joined.length === locked.length;
  };
  // A pending invite to this person's address becomes a membership first, as for one chat.
  if (!await addJoined() && (await syncPendingMemberships(db, tenantId, userId)).length > 0) await addJoined();
  return reached;
}

/**
 * The shared chat-access guard. Returns the chat row (id + ownerId + visibility,
 * plus any `selectExtra` columns) when the caller may access it, else null.
 *
 * `userId === null` is the gateway/MCP path: tenant-wide access, matching the
 * brain.* built-in tools (no per-user visibility gate).
 */
export async function resolveChatAccess<E extends Record<string, unknown> = Record<string, never>>(
  db: Db,
  params: { chatId: number; tenantId: number; userId: string | null; selectExtra?: E },
): Promise<({ id: number; ownerId: string | null; visibility: string } & { [K in keyof E]: unknown }) | null> {
  const { chatId, tenantId, userId, selectExtra } = params;
  const columns = {
    id: brainChats.id,
    ownerId: brainChats.userId,
    visibility: brainChats.visibility,
    ...(selectExtra ?? {}),
  };
  const [chat] = await db
    .select(columns as typeof columns & { id: typeof brainChats.id })
    .from(brainChats)
    .where(and(
      eq(brainChats.id, chatId),
      eq(brainChats.tenantId, tenantId),
      inArray(brainChats.origin, ACCESSIBLE_ORIGINS as unknown as string[]),
    ))
    .limit(1);
  if (!chat) return null;

  const c = chat as unknown as { ownerId: string | null; visibility: string };
  // Gateway/MCP callers (no user identity) get tenant-wide access.
  if (!userId) return chat as never;
  if (opensUninvited(c, userId)) return chat as never;

  // Locked: owner or active member only.
  const isMember = async () => {
    const [m] = await db
      .select({ id: chatMembers.id })
      .from(chatMembers)
      .where(and(
        eq(chatMembers.chatId, chatId),
        eq(chatMembers.tenantId, tenantId),
        eq(chatMembers.userId, userId),
        eq(chatMembers.status, 'active'),
      ))
      .limit(1);
    return !!m;
  };
  if (await isMember()) return chat as never;
  // Maybe a pending invite addressed this user's email — convert then re-check.
  await syncPendingMemberships(db, tenantId, userId);
  if (await isMember()) return chat as never;
  return null;
}
