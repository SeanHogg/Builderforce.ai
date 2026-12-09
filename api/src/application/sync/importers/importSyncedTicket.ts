/**
 * G17 — import a ticket as history, not as a command.
 *
 * Direct insert/update of the `tasks` row. Does not call TaskService, does not
 * open a run, does not assign an agent, does not send a mention, and does not
 * file a remediation. Agent-assignment columns are never written, even if the
 * client payload carries them. A human assignee is written only when it is an
 * active member of the caller's tenant (`ticket_assignee_invalid` otherwise).
 *
 * Writes go through `tx`, the push's unit-of-work transaction, inside a
 * savepoint: a lost key race rolls back only this write, never the receipt
 * transaction around it.
 */

import { and, eq, inArray } from 'drizzle-orm';
import { CLIENT_REPORTED_EVIDENCE, withinPendingHoldWindow } from '../../../domain/sync/occurredAtGate';
import { isJournalEventId } from '../../../domain/sync/syncProtocol';
import { bumpChatTicketLinkCaches, chatTicketLinkExists, upsertChatTicketLink } from '../../brain/chatTicketLinkWrite';
import { ticketKindForTaskType } from '../../brain/chatTicketTypes';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import type { Tx } from '../../../infrastructure/database/connection';
import { chatTicketLinks, tasks } from '../../../infrastructure/database/schema';
import { scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { isUniqueViolation } from '../../../infrastructure/database/uniqueViolation';
import type { SyncEntityMappingRow, SyncEventInput, SyncImportContext, SyncStoreSet } from '../syncPorts';
import {
  appliedExisting,
  appliedNew,
  conflict,
  insertedId,
  mappedChat,
  mutateGate,
  pending,
  preludeRejection,
  rejected,
  sameCanonical,
  type BoundedImportOutcome,
} from './index';
import { mappedServerKey } from '../syncIds';

const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
type TicketPriority = (typeof PRIORITIES)[number];
/** The `task_type` values a device may create (the planning tiers a chat can be tied to). */
const TASK_TYPES = ['task', 'epic', 'gap'] as const;
type TicketTaskType = (typeof TASK_TYPES)[number];

export const TICKET_ENTITY_TYPES = ['ticket'] as const;

interface TicketPayload {
  projectId: string;
  title: string;
  description?: string;
  status: string;
  priority: TicketPriority;
  parentTicketId?: string;
  archived: boolean;
  assignedUserId?: string;
  /** Absent ⇒ 'task'. */
  taskType: TicketTaskType;
  /** The device's chat (client UUID) the ticket was created in; the server links it 'created'. */
  chatClientId?: string;
}

function isTaskType(value: string): value is TicketTaskType {
  return (TASK_TYPES as readonly string[]).includes(value);
}

type Parsed<T> = { ok: true; value: T } | { ok: false; detail: string };

function isPriority(value: string): value is TicketPriority {
  return (PRIORITIES as readonly string[]).includes(value);
}

function readTicket(payload: unknown, fallbackStatus: string | null): Parsed<TicketPayload> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { ok: false, detail: 'payload_invalid' };
  const raw = payload as Record<string, unknown>;
  if (typeof raw.projectId !== 'string' || raw.projectId.trim() === '') return { ok: false, detail: 'ticket_project_required' };
  if (typeof raw.title !== 'string') return { ok: false, detail: 'ticket_title_invalid' };
  const title = raw.title.trim();
  if (title === '' || title.length > 500) return { ok: false, detail: 'ticket_title_invalid' };
  if (raw.description !== undefined && typeof raw.description !== 'string') return { ok: false, detail: 'ticket_description_invalid' };
  if (typeof raw.description === 'string' && raw.description.length > 100_000) return { ok: false, detail: 'ticket_description_invalid' };
  const status = raw.status === undefined ? fallbackStatus : raw.status;
  if (typeof status !== 'string' || status.trim() === '' || status.length > 64) return { ok: false, detail: 'ticket_status_invalid' };
  let priority: TicketPriority = 'medium';
  if (raw.priority !== undefined) {
    if (typeof raw.priority !== 'string' || !isPriority(raw.priority)) return { ok: false, detail: 'ticket_priority_invalid' };
    priority = raw.priority;
  }
  if (raw.parentTicketId !== undefined && (typeof raw.parentTicketId !== 'string' || raw.parentTicketId.trim() === '')) {
    return { ok: false, detail: 'parent_ticket_invalid' };
  }
  if (raw.archived !== undefined && typeof raw.archived !== 'boolean') return { ok: false, detail: 'ticket_archived_invalid' };
  if (raw.assignedUserId !== undefined && (typeof raw.assignedUserId !== 'string' || raw.assignedUserId.length === 0 || raw.assignedUserId.length > 36)) {
    return { ok: false, detail: 'ticket_assignee_invalid' };
  }
  let taskType: TicketTaskType = 'task';
  if (raw.taskType !== undefined) {
    if (typeof raw.taskType !== 'string' || !isTaskType(raw.taskType)) return { ok: false, detail: 'ticket_task_type_invalid' };
    taskType = raw.taskType;
  }
  if (raw.chatClientId !== undefined && !isJournalEventId(raw.chatClientId)) return { ok: false, detail: 'ticket_chat_invalid' };
  return {
    ok: true,
    value: {
      taskType,
      ...(typeof raw.chatClientId === 'string' ? { chatClientId: raw.chatClientId } : {}),
      projectId: raw.projectId,
      title,
      description: typeof raw.description === 'string' ? raw.description : undefined,
      status,
      priority,
      parentTicketId: typeof raw.parentTicketId === 'string' ? raw.parentTicketId : undefined,
      archived: raw.archived === true,
      assignedUserId: typeof raw.assignedUserId === 'string' ? raw.assignedUserId : undefined,
    },
  };
}

function taskKey(clientEntityId: string): string {
  const suffix = clientEntityId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 90) || 'TICKET';
  return `SYNC-${suffix}`.slice(0, 100);
}

function canonical(
  payload: TicketPayload,
  projectServerId: number,
  parentServerId: number | null,
): Record<string, unknown> {
  return {
    projectId: String(projectServerId),
    title: payload.title,
    ...(payload.description !== undefined ? { description: payload.description } : {}),
    status: payload.status,
    priority: payload.priority,
    ...(parentServerId !== null ? { parentTicketId: String(parentServerId) } : {}),
    archived: payload.archived,
    ...(payload.assignedUserId !== undefined ? { assignedUserId: payload.assignedUserId } : {}),
    // Only when they say something: a plain task from before these fields existed keeps
    // the canonical form (and hash) it was mapped under, so its replay is not a conflict.
    ...(payload.taskType !== 'task' ? { taskType: payload.taskType } : {}),
    ...(payload.chatClientId !== undefined ? { chatClientId: payload.chatClientId } : {}),
  };
}

async function writeFailure(error: unknown, operation: string): Promise<BoundedImportOutcome> {
  if (isUniqueViolation(error)) return rejected('ticket_key_conflict');
  reportCaughtError(error, { source: 'application/sync/importers/importSyncedTicket.ts', operation });
  return rejected('ticket_write_failed');
}

/**
 * A reference that resolved to nothing: a client UUID whose entity has not mapped yet is HELD
 * while the event is young (its parent is probably still in flight); a decimal id the tenant
 * does not own, or a UUID that stayed unmapped past the window, is a permanent rejection.
 */
function unresolved(
  event: SyncEventInput,
  ctx: SyncImportContext,
  reference: string,
  code: 'project' | 'parent_ticket',
): BoundedImportOutcome {
  if (isJournalEventId(reference.trim()) && withinPendingHoldWindow(event.occurredAt, ctx.now)) {
    return pending(`${code}_pending`);
  }
  return rejected(`${code}_unresolved`);
}

async function resolveRefs(
  event: SyncEventInput,
  payload: TicketPayload,
  ctx: SyncImportContext,
): Promise<{ projectServerId: number; parentServerId: number | null; assigneeDropped: boolean } | BoundedImportOutcome> {
  // An assignee who is not a member is dropped, not fatal: the ticket is the fact worth keeping.
  const assigneeDropped = payload.assignedUserId !== undefined && !(await ctx.isTenantMember(payload.assignedUserId));
  const projectServerId = await ctx.resolveProjectId(payload.projectId);
  if (projectServerId === null) return unresolved(event, ctx, payload.projectId, 'project');
  if (payload.parentTicketId === undefined) return { projectServerId, parentServerId: null, assigneeDropped };
  const parentServerId = await ctx.resolveTaskId(payload.parentTicketId);
  if (parentServerId === null) return unresolved(event, ctx, payload.parentTicketId, 'parent_ticket');
  // A tenant-owned parent in ANOTHER project is still not a valid parent: a subticket belongs to its
  // parent's project (the local repository enforces it for local parents; this is the server's check).
  if ((await ctx.resolveTaskProjectId(parentServerId)) !== projectServerId) return rejected('parent_ticket_cross_project');
  return { projectServerId, parentServerId, assigneeDropped };
}

/**
 * The chat link is best-effort: the ticket is the fact, the link is lineage. A chat that is
 * another destination's or not the caller's, or one that stayed unmapped past the hold window,
 * imports the ticket WITHOUT the link (the reason rides the receipt detail). Only a young event
 * whose chat has not mapped yet is held.
 */
type ChatLinkDecision =
  | { kind: 'link'; chatId: number }
  | { kind: 'none'; detail?: string }
  | { kind: 'hold' };

async function decideChatLink(
  event: SyncEventInput,
  payload: TicketPayload,
  ctx: SyncImportContext,
  stores: SyncStoreSet,
  holdable: boolean,
): Promise<ChatLinkDecision> {
  if (payload.chatClientId === undefined) return { kind: 'none' };
  const chat = await mappedChat(stores, ctx, payload.chatClientId);
  if (chat.kind === 'own') return { kind: 'link', chatId: chat.chatId };
  if (chat.kind === 'foreign') return { kind: 'none', detail: 'ticket_chat_link_skipped_not_owned' };
  if (holdable && withinPendingHoldWindow(event.occurredAt, ctx.now)) return { kind: 'hold' };
  return { kind: 'none', detail: 'ticket_chat_link_skipped_unmapped' };
}

/** Write the 'created' link inside `savepoint`; the cache bump waits for the push's commit. */
async function linkCreated(
  savepoint: Tx,
  ctx: SyncImportContext,
  chatId: number,
  taskType: TicketTaskType,
  ticketId: number,
): Promise<void> {
  await upsertChatTicketLink(savepoint, {
    tenantId: ctx.auth.tenantId,
    chatId,
    kind: ticketKindForTaskType(taskType),
    ref: String(ticketId),
    linkType: 'created',
    createdBy: ctx.auth.userId,
  });
  ctx.afterCommit(() => bumpChatTicketLinkCaches(ctx.auth.tenantId, chatId));
}

/** A pure replay reads and stops: write the link only when it is actually missing. */
async function linkIfMissing(savepoint: Tx, ctx: SyncImportContext, chatId: number, taskType: TicketTaskType, ticketId: number): Promise<void> {
  const kind = ticketKindForTaskType(taskType);
  if (await chatTicketLinkExists(savepoint, ctx.auth.tenantId, chatId, kind, String(ticketId))) return;
  await linkCreated(savepoint, ctx, chatId, taskType, ticketId);
}

/**
 * Insert the ticket row and, best-effort, its 'created' link. The link has its own nested
 * savepoint, so a failed link rolls back to here and the ticket row still commits.
 */
async function insertWithLink(
  savepoint: Tx,
  ctx: SyncImportContext,
  event: SyncEventInput,
  payload: TicketPayload,
  refs: { projectServerId: number; parentServerId: number | null },
  chatId: number | null,
): Promise<{ id: number | null; linkFailed: boolean }> {
  const rows = await savepoint.insert(tasks).values({
    projectId: refs.projectServerId,
    tenantId: ctx.auth.tenantId,
    key: taskKey(event.clientEntityId),
    title: payload.title,
    description: payload.description ?? null,
    status: payload.status,
    priority: payload.priority,
    parentTaskId: refs.parentServerId,
    assignedUserId: payload.assignedUserId ?? null,
    archived: payload.archived,
    source: CLIENT_REPORTED_EVIDENCE,
    taskType: payload.taskType,
    updatedAt: ctx.now,
  }).returning({ id: tasks.id });
  const id = insertedId(rows);
  if (id === null || chatId === null) return { id, linkFailed: false };
  try {
    await savepoint.transaction((linkPoint) => linkCreated(linkPoint, ctx, chatId, payload.taskType, id));
  } catch (error) {
    reportCaughtError(error, { source: 'application/sync/importers/importSyncedTicket.ts', operation: 'linkCreated' });
    return { id, linkFailed: true };
  }
  return { id, linkFailed: false };
}

/**
 * The ticket is already imported and this is the same ticket again. If an earlier delivery
 * imported it without its chat link (the chat had not mapped, or was not the caller's then) and
 * the chat is the caller's own now, add the link; `upsertChatTicketLink` is idempotent, so a
 * further replay changes nothing. Never holds: the ticket exists, the answer is `applied`.
 */
async function completeMissingLink(
  event: SyncEventInput,
  ctx: SyncImportContext,
  stores: SyncStoreSet,
  tx: Tx,
  mapping: SyncEntityMappingRow,
  payload: TicketPayload,
  stored: Record<string, unknown>,
): Promise<BoundedImportOutcome> {
  const ticketId = mappedServerKey(mapping);
  if (ticketId === null || payload.chatClientId === undefined) return appliedExisting(mapping, stored);
  const link = await decideChatLink(event, payload, ctx, stores, false);
  if (link.kind !== 'link') return appliedExisting(mapping, stored);
  try {
    await tx.transaction((savepoint) => linkIfMissing(savepoint, ctx, link.chatId, payload.taskType, ticketId));
  } catch (error) {
    reportCaughtError(error, { source: 'application/sync/importers/importSyncedTicket.ts', operation: 'completeMissingLink' });
  }
  return appliedExisting(mapping, stored);
}

async function createTicket(
  event: SyncEventInput,
  ctx: SyncImportContext,
  stores: SyncStoreSet,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
): Promise<BoundedImportOutcome> {
  const parsed = readTicket(event.payload, 'backlog');
  if (!parsed.ok) return rejected(parsed.detail);
  const requested = parsed.value;
  const refs = await resolveRefs(event, requested, ctx);
  if ('status' in refs) return refs;
  const payload: TicketPayload = refs.assigneeDropped ? { ...requested, assignedUserId: undefined } : requested;
  const stored = canonical(payload, refs.projectServerId, refs.parentServerId);
  if (mapping) {
    if (mapping.destinationKey !== ctx.destinationKey) return rejected('destination_mismatch');
    if (sameCanonical(mapping, stored)) return completeMissingLink(event, ctx, stores, tx, mapping, payload, stored);
    return conflict(mapping, 'entity_already_imported');
  }
  // Resolved BEFORE the write: a young event whose chat is still in flight is held
  // (`dependency_pending`, nothing written); every other non-own chat just skips the link.
  const link = await decideChatLink(event, payload, ctx, stores, true);
  if (link.kind === 'hold') return pending('ticket_chat_pending');
  const chatId = link.kind === 'link' ? link.chatId : null;
  try {
    // The row and its 'created' link commit or roll back together (one savepoint).
    const { id, linkFailed } = await tx.transaction((savepoint) => insertWithLink(savepoint, ctx, event, payload, refs, chatId));
    if (id === null) return rejected('ticket_insert_failed');
    const applied = appliedNew(String(id), 1, ctx.destinationKey, stored);
    const detail = [
      linkFailed ? 'ticket_chat_link_failed' : link.kind === 'none' ? link.detail : undefined,
      refs.assigneeDropped ? 'ticket_assignee_dropped' : undefined,
    ].filter(Boolean).join(',');
    return detail ? { ...applied, detail } : applied;
  } catch (error) {
    return writeFailure(error, 'createTicket');
  }
}

/**
 * A ticket's chat links are addressed by kind (`epic` | `gap` | `task`), which follows its task
 * type. When a synced edit changes the type, move the links onto the new kind (the ticket's id is
 * numeric text, so no strategy-tier ref can collide) and bump the affected chats after commit.
 */
async function retargetLinks(savepoint: Tx, ctx: SyncImportContext, ticketId: number, taskType: TicketTaskType): Promise<void> {
  const kind = ticketKindForTaskType(taskType);
  const ref = String(ticketId);
  const others = (['epic', 'gap', 'task'] as const).filter((candidate) => candidate !== kind);
  const rows = await savepoint.select({ id: chatTicketLinks.id, chatId: chatTicketLinks.chatId, linkType: chatTicketLinks.linkType })
    .from(chatTicketLinks)
    .where(scopedToTenant(chatTicketLinks, ctx.auth.tenantId, eq(chatTicketLinks.ticketRef, ref), inArray(chatTicketLinks.ticketKind, others)));
  if (!Array.isArray(rows)) return;
  for (const row of rows) {
    // The unique (chat, kind, ref) index: a chat that already links this ticket under the new kind
    // keeps that row (taking the 'created' lineage if the old one had it) and the old one goes.
    const [existing] = await savepoint.select({ id: chatTicketLinks.id, linkType: chatTicketLinks.linkType }).from(chatTicketLinks)
      .where(scopedToTenant(chatTicketLinks, ctx.auth.tenantId, eq(chatTicketLinks.chatId, row.chatId), eq(chatTicketLinks.ticketKind, kind), eq(chatTicketLinks.ticketRef, ref))).limit(1);
    if (existing) {
      if (row.linkType === 'created' && existing.linkType !== 'created') {
        await savepoint.update(chatTicketLinks).set({ linkType: 'created' }).where(scopedToTenant(chatTicketLinks, ctx.auth.tenantId, eq(chatTicketLinks.id, existing.id)));
      }
      await savepoint.delete(chatTicketLinks).where(scopedToTenant(chatTicketLinks, ctx.auth.tenantId, eq(chatTicketLinks.id, row.id)));
    } else {
      await savepoint.update(chatTicketLinks).set({ ticketKind: kind }).where(scopedToTenant(chatTicketLinks, ctx.auth.tenantId, eq(chatTicketLinks.id, row.id)));
    }
    ctx.afterCommit(() => bumpChatTicketLinkCaches(ctx.auth.tenantId, row.chatId));
  }
}

async function updateWithLinks(
  savepoint: Tx,
  ctx: SyncImportContext,
  id: number,
  payload: TicketPayload,
  refs: { projectServerId: number; parentServerId: number | null },
): Promise<unknown> {
  const updated = await savepoint.update(tasks).set({
    projectId: refs.projectServerId,
    title: payload.title,
    description: payload.description ?? null,
    status: payload.status,
    priority: payload.priority,
    parentTaskId: refs.parentServerId,
    assignedUserId: payload.assignedUserId ?? null,
    archived: payload.archived,
    taskType: payload.taskType,
    updatedAt: ctx.now,
  }).where(and(eq(tasks.id, id), eq(tasks.tenantId, ctx.auth.tenantId))).returning({ id: tasks.id });
  if (insertedId(updated) !== null) await retargetLinks(savepoint, ctx, id, payload.taskType);
  return updated;
}

async function updateTicket(
  event: SyncEventInput,
  ctx: SyncImportContext,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
): Promise<BoundedImportOutcome> {
  const gate = mutateGate(event, ctx, mapping);
  if (gate) return gate;
  const current = mapping as SyncEntityMappingRow;
  const id = mappedServerKey(current);
  if (id === null) return rejected('server_id_invalid');
  const parsed = readTicket(event.payload, null);
  if (!parsed.ok) return rejected(parsed.detail);
  const requested = parsed.value;
  const refs = await resolveRefs(event, requested, ctx);
  if ('status' in refs) return refs;
  const payload: TicketPayload = refs.assigneeDropped ? { ...requested, assignedUserId: undefined } : requested;
  const stored = canonical(payload, refs.projectServerId, refs.parentServerId);
  if (sameCanonical(current, stored)) return appliedExisting(current, stored);
  try {
    const rows = await tx.transaction((savepoint) => updateWithLinks(savepoint, ctx, id, payload, refs));
    if (insertedId(rows) === null) return rejected('ticket_not_found');
    const applied = appliedNew(current.serverId, current.serverVersion + 1, ctx.destinationKey, stored);
    return refs.assigneeDropped ? { ...applied, detail: 'ticket_assignee_dropped' } : applied;
  } catch (error) {
    return writeFailure(error, 'updateTicket');
  }
}

async function deleteTicket(
  event: SyncEventInput,
  ctx: SyncImportContext,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
): Promise<BoundedImportOutcome> {
  const tombstone = { archived: true };
  const gate = mutateGate(event, ctx, mapping, tombstone);
  if (gate) return gate;
  const current = mapping as SyncEntityMappingRow;
  const id = mappedServerKey(current);
  if (id === null) return rejected('server_id_invalid');
  try {
    const rows = await tx.transaction((savepoint) => savepoint.update(tasks).set({
      archived: true,
      updatedAt: ctx.now,
    }).where(and(eq(tasks.id, id), eq(tasks.tenantId, ctx.auth.tenantId))).returning({ id: tasks.id }));
    if (insertedId(rows) === null) return rejected('ticket_not_found');
    return appliedNew(current.serverId, current.serverVersion + 1, ctx.destinationKey, tombstone);
  } catch (error) {
    return writeFailure(error, 'deleteTicket');
  }
}

/**
 * Apply one already-validated ticket mutation through the unit-of-work `tx`.
 * The row is a historical fact: `source` is client-reported, `taskType` is the
 * device's (`task` | `epic` | `gap`, default `task`), and no agent column is set.
 * A ticket that names its chat (`chatClientId`) is linked to it as 'created'.
 */
export async function importSyncedTicket(
  event: SyncEventInput,
  ctx: SyncImportContext,
  stores: SyncStoreSet,
  tx: Tx,
): Promise<BoundedImportOutcome> {
  if (event.entityType !== 'ticket') return rejected('entity_type_rejected');
  const prelude = preludeRejection(event, ctx);
  if (prelude) return prelude;
  const mapping = await stores.findMapping(ctx.auth.tenantId, event.entityType, event.clientEntityId);
  if (event.operation === 'delete') return deleteTicket(event, ctx, tx, mapping);
  if (event.operation === 'update') return updateTicket(event, ctx, tx, mapping);
  if (event.operation === 'create' || event.operation === 'import') return createTicket(event, ctx, stores, tx, mapping);
  return rejected('operation_unsupported');
}
