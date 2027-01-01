/**
 * BOARD CONFLICTS — what a person sees when two writers touched the SAME object, and how they settle it.
 *
 * The server's rule (`conflictPolicy`): a writer whose `baseVersion` is behind gets a `conflict`
 * receipt; the event is HELD (not lost, not retried blindly). Nothing is dropped and nothing is
 * decided by timestamp. This module turns each held canvas event into a `SyncConflict` record that
 * keeps BOTH payloads — the local record stays rendered; the server's value is retrievable — and
 * gives the three settlements the side panel offers:
 *
 *   - `mine`          keep this device's value: the held event is replaced by one based on the server's version;
 *   - `theirs`        take the server's value locally (no event: it is the server's word);
 *   - `restore-copy`  for edit-vs-delete (delete wins, policy rule 1): the edit is kept as a NEW object, since
 *                     a tombstoned id can never be revived.
 *
 * Two edits to DIFFERENT objects never reach here: per-object records exist so they simply merge.
 * The remote value comes from the reconcile source's fresh snapshot (`captureBoardConflicts`).
 */

import {
  CANVAS_ENTITY_TYPES,
  settleRefusedWrites,
  type JournalEvent,
  type LocalFirstStore,
  type LocalFirstTransaction,
  type LocalRecord,
  type SyncConflict,
} from '@builderforce/local-first';
import { changedBoardPayload } from './boardChange';
import { appendRecordEvent, writeRecord, type JournalContext } from './boardJournal';
import { serverProvenance, withWriter } from './boardWriter';
import { writeProvenance } from './roomDeclaration';
import { sameServerValue, withServerBoardFields } from './boardServerForm';
import { unuploadedMediaIn } from './heldBackRows';
import {
  CANVAS_BOARD,
  CANVAS_EDGE,
  CANVAS_OBJECT,
  edgePayloadOf,
  objectPayloadOf,
  syncedBoardPayload,
  type BoardPayload,
  type EdgePayload,
  type ObjectPayload,
  type ServerBoardSnapshot,
} from './boardRecords';

export type ConflictChoice = 'mine' | 'theirs' | 'restore-copy';

const canvasTypes: ReadonlySet<string> = new Set(CANVAS_ENTITY_TYPES);

/** One conflict per OBJECT: however many of its events are held, the person decides once. */
const conflictIdOf = (event: Pick<JournalEvent, 'entityType' | 'clientEntityId'>): string => `canvas:${event.entityType}:${event.clientEntityId}`;

const isHeldConflict = (event: Readonly<JournalEvent>): boolean =>
  !event.deadLetter && event.holdKind === 'conflict' && canvasTypes.has(event.entityType);

/**
 * The record the server holds for an entity, rebuilt from its snapshot; a tombstone when the snapshot omits it.
 * It carries who wrote that value and when (`snapshot.authors`), else the time it was captured. The snapshot is indexed
 * once, so asking for many records of one board stays linear.
 */
function remoteRecordsOf(snapshot: ServerBoardSnapshot, at: string): (local: LocalRecord) => LocalRecord {
  const objects = new Map(snapshot.graph.objects.map((row) => [row.id, row]));
  const connections = new Map(snapshot.graph.connections.map((row) => [row.id, row]));
  return (local) => {
    const version = snapshot.versions?.[local.id] ?? snapshot.revision;
    const author = snapshot.authors?.[local.id];
    const when = author?.updatedAt ?? at;
    const base = { id: local.id, entityType: local.entityType, schemaVersion: local.schemaVersion, version, destination: local.destination, occurredAt: when, updatedAt: when, provenance: serverProvenance(author) };
    if (local.entityType === CANVAS_OBJECT) {
      const object = objects.get(local.id);
      return object
        ? { ...base, payload: objectPayloadOf(snapshot.id, { ...object, canvasData: object.canvasData ?? {}, content: object.content ?? {} }) }
        : { ...base, occurredAt: at, updatedAt: at, payload: local.payload, deletedAt: at };
    }
    if (local.entityType === CANVAS_EDGE) {
      const connection = connections.get(local.id);
      return connection
        ? { ...base, payload: edgePayloadOf(snapshot.id, { ...connection, metadata: connection.metadata ?? {} }) }
        : { ...base, occurredAt: at, updatedAt: at, payload: local.payload, deletedAt: at };
    }
    // A board's server value is what a header edit can change: its title, mode and folder (one another writer changed is theirs).
    return { ...base, payload: { title: snapshot.title, ...(snapshot.mode !== undefined ? { mode: snapshot.mode } : {}), ...(snapshot.folder !== undefined ? { folder: snapshot.folder } : {}) } };
  };
}

/** What this device wants the server to hold for a record (a board: its synced fields only). */
const localValueOf = (local: LocalRecord): unknown =>
  local.entityType === CANVAS_BOARD ? syncedBoardPayload(local.payload as BoardPayload) : local.payload;

/** Every live pending event of the record (held or queued): the ones a settlement acknowledges. */
async function heldEventsOf(tx: LocalFirstTransaction, local: Pick<LocalRecord, 'id' | 'entityType'>): Promise<JournalEvent[]> {
  const events: JournalEvent[] = [];
  await tx.scanPending((event) => {
    if (!event.deadLetter && event.clientEntityId === local.id && event.entityType === local.entityType) events.push(event as JournalEvent);
  });
  return events;
}

/** The latest-sequenced of a record's pending events: the write that carries the value this device still has to send. */
const newestOf = (events: readonly JournalEvent[]): JournalEvent | undefined =>
  events.reduce<JournalEvent | undefined>((last, event) => (!last || event.localSequence > last.localSequence ? event : last), undefined);

/**
 * Keep this device's value over the server's, `theirs`: the server's version becomes the new base, and a name and a folder take the place of
 * the server's, so the re-sent write is the NEXT one, not a second conflict. The caller has acknowledged the held events. A value naming
 * media that is not uploaded is not queued here: the upload queue sends it, over this same base, once it is.
 */
async function rebaseOntoServer(tx: LocalFirstTransaction, current: LocalRecord, theirs: LocalRecord, stamp: string): Promise<void> {
  await tx.putMapping({ destination: current.destination, entityType: current.entityType, clientEntityId: current.id, serverId: current.id, serverVersion: theirs.version });
  const rewritten: LocalRecord = { ...current, version: current.version + 1, baseVersion: current.version, updatedAt: stamp };
  await tx.put(rewritten, current.version);
  if ((await unuploadedMediaIn(tx, current.payload)).length > 0) return;
  await appendRecordEvent(
    tx,
    rewritten,
    current.entityType === CANVAS_BOARD
      ? { syncPayload: changedBoardPayload(current.payload as BoardPayload, theirs.payload as BoardPayload) }
      : { boardId: (current.payload as { boardId: string }).boardId },
  );
}

/**
 * Record a `SyncConflict` for every held-in-conflict canvas event of this board that has none yet,
 * with the server's value from `remote` beside the local one. Returns how many were recorded.
 *
 * Two holds are NOT a question for the person:
 *   - OWN ECHO: the server already holds this device's value (`sameServerValue`) — its version moved for a reason of its
 *     own, or the same edit reached it another way. The held events are acknowledged and the mapping takes its version.
 *   - ALREADY ANSWERED: the person settled exactly this pair (this device's value against this same server value) by
 *     choosing "Keep mine", and the re-sent write met the same server value again. That decision is
 *     applied again (`rebaseOntoServer`) instead of asking twice. A different value on either side is a new question.
 * Both hold only while this device's value is still unsent (the record's newest pending write carries it): a later write
 * accepted past the held one overwrote the other writer's value, and that is always asked.
 */
export async function captureBoardConflicts(
  store: LocalFirstStore,
  remote: ServerBoardSnapshot,
  options: { now?: () => Date } = {},
): Promise<number> {
  const at = (options.now?.() ?? new Date()).toISOString();
  return store.transact(async (tx) => {
    const conflicts = await tx.conflicts();
    // Only OPEN conflicts count: a settled one must not hide the object's next conflict.
    const known = new Set(conflicts.filter((conflict) => !conflict.resolvedAt).map((conflict) => conflict.id));
    const settled = new Map(conflicts.filter((conflict) => conflict.resolvedAt).map((conflict) => [conflict.id, conflict]));
    const held: JournalEvent[] = [];
    await tx.scanPending((event) => { if (isHeldConflict(event)) held.push(event as JournalEvent); });
    if (held.length === 0) return 0;
    const theirsOf = remoteRecordsOf(remote, at);
    let recorded = 0;
    for (const event of held) {
      const id = conflictIdOf(event);
      if (known.has(id)) continue;
      const local = await tx.get(event.entityType, event.clientEntityId);
      if (!local) continue;
      const owner = event.entityType === CANVAS_BOARD ? event.clientEntityId : (event.payload as { boardId?: string } | null)?.boardId;
      if (owner !== remote.id) continue;
      const theirs = theirsOf(local);
      known.add(id);
      const mine = localValueOf(local);
      const pending = await heldEventsOf(tx, local);
      // Both sides live: a held DELETE keeps its last payload, so "same value" would acknowledge (lose) the delete.
      const bothLive = !local.deletedAt && !theirs.deletedAt;
      // This device's value is still UNSENT only when the record's NEWEST pending write carries it. When a later write of
      // the record was already ACCEPTED past this held one (its base was the other writer's version), the server holds this
      // device's value only because that later write overwrote the other writer's: the held write is a genuine conflict,
      // never an own echo, and never a repeat of a settled pair.
      const unsent = bothLive && sameServerValue(local.entityType, mine, newestOf(pending)?.payload);
      if (unsent && sameServerValue(local.entityType, mine, theirs.payload)) {
        await tx.acknowledge(pending.map((row) => row.eventId));
        await settleRefusedWrites(tx, local);
        await tx.putMapping({ destination: local.destination, entityType: local.entityType, clientEntityId: local.id, serverId: local.id, serverVersion: theirs.version });
        continue;
      }
      const answered = settled.get(id);
      if (answered && unsent && !answered.local.deletedAt
        && sameServerValue(local.entityType, localValueOf(answered.local), mine)
        && sameServerValue(local.entityType, answered.remote.payload, theirs.payload)) {
        await tx.acknowledge(pending.map((row) => row.eventId));
        await rebaseOntoServer(tx, local, theirs, at);
        continue;
      }
      await tx.putConflict({
        id,
        clientEntityId: local.id,
        entityType: local.entityType,
        local,
        remote: theirs,
        reason: theirs.deletedAt ? 'edit_vs_remote_delete' : 'same_object_edited',
        createdAt: at,
      });
      recorded += 1;
    }
    return recorded;
  });
}

export const TAB_REASON = 'concurrent_tab_edit';

/** One conflict per OBJECT: a later bump of the same object updates its conflict, never adds another. */
const tabConflictId = (existing: Pick<LocalRecord, 'entityType' | 'id'>): string => `tab:${existing.entityType}:${existing.id}`;

/**
 * Two tabs of one browser edited the SAME object. The store serialises their commits, so the second
 * tab would silently overwrite the first; instead its proposed value is kept beside the stored one
 * as a conflict (`local` = this tab's proposal, `remote` = what the other tab committed) and the
 * stored value stays. The conflict is keyed on the object, so however many times the other tab
 * bumps it, the person sees ONE conflict for it.
 */
export async function recordTabConflict(
  tx: LocalFirstTransaction,
  ctx: JournalContext,
  existing: LocalRecord,
  proposed: unknown,
): Promise<void> {
  const at = (ctx.now?.() ?? new Date()).toISOString();
  const id = tabConflictId(existing);
  const open = (await tx.conflicts()).find((conflict) => conflict.id === id && !conflict.resolvedAt);
  await tx.putConflict({
    id,
    clientEntityId: existing.id,
    entityType: existing.entityType,
    local: { ...existing, version: existing.version + 1, baseVersion: existing.version, updatedAt: at, payload: proposed, provenance: writeProvenance(ctx, existing, { entityType: existing.entityType, payload: proposed }) },
    remote: existing,
    reason: TAB_REASON,
    createdAt: open?.createdAt ?? at,
  });
}

export const REFUSED_REASON = 'write_refused';

/**
 * A write the server REFUSED is about to be replaced by the server's value: offer it to the person first. Returns true
 * when the row must keep its own value until they choose; false when the server already holds that value.
 * One per read of the board: the stored conflicts and the snapshot are read once, at the first refused row, for all of them.
 */
export function refusedWriteOffers(tx: LocalFirstTransaction, remote: ServerBoardSnapshot, at: string): (local: LocalRecord) => Promise<boolean> {
  const load = async () => ({
    theirsOf: remoteRecordsOf(remote, at),
    openSince: new Map((await tx.conflicts()).filter((conflict) => !conflict.resolvedAt).map((conflict) => [conflict.id, conflict.createdAt])),
  });
  let loaded: ReturnType<typeof load> | undefined;
  return async (local) => {
    const { theirsOf, openSince } = await (loaded ??= load());
    const theirs = theirsOf(local);
    if (!theirs.deletedAt && sameServerValue(local.entityType, localValueOf(local), theirs.payload)) return false;
    const id = conflictIdOf({ entityType: local.entityType, clientEntityId: local.id });
    await tx.putConflict({
      id,
      clientEntityId: local.id,
      entityType: local.entityType,
      local,
      remote: theirs,
      reason: theirs.deletedAt ? 'edit_vs_remote_delete' : REFUSED_REASON,
      createdAt: openSince.get(id) ?? at,
    });
    return true;
  };
}

/** Close the offers whose refused write has since left the journal (a later write of the row was accepted). */
export async function closeSupersededRefusals(tx: LocalFirstTransaction, stillRefused: (local: LocalRecord) => boolean, at: string): Promise<void> {
  const stale = (await tx.conflicts()).filter((conflict) => !conflict.resolvedAt && conflict.reason === REFUSED_REASON && !stillRefused(conflict.local));
  for (const conflict of stale) await tx.putConflict({ ...conflict, resolvedAt: at });
}

/** The unresolved conflicts of a board, oldest first — what the notice and its side panel list. */
export async function listBoardConflicts(store: LocalFirstStore, boardId: string): Promise<SyncConflict[]> {
  const all = await store.read((tx) => tx.conflicts());
  return all
    .filter((conflict) => !conflict.resolvedAt && canvasTypes.has(conflict.entityType))
    .filter((conflict) => {
      const payload = conflict.local.payload as { boardId?: string } | undefined;
      return conflict.entityType === CANVAS_BOARD ? conflict.clientEntityId === boardId : payload?.boardId === boardId;
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export interface ConflictResolveContext extends JournalContext {
  store: LocalFirstStore;
  newId?: () => string;
}

/** Settle one conflict. Throws when the conflict is unknown or already settled. */
export async function resolveBoardConflict(plain: ConflictResolveContext, conflictId: string, choice: ConflictChoice): Promise<void> {
  const ctx = withWriter(plain);
  const stamp = (ctx.now?.() ?? new Date()).toISOString();
  await ctx.store.transact(async (tx) => {
    const conflict = (await tx.conflicts()).find((row) => row.id === conflictId);
    if (!conflict || conflict.resolvedAt) throw new Error(`conflict_not_open: ${conflictId}`);
    const { local, remote } = conflict;
    const current = await tx.get(local.entityType, local.id);
    if (!current) throw new Error(`conflict_record_missing: ${conflictId}`);
    if (conflict.reason === TAB_REASON) {
      // The other tab's value is already the stored one; "mine" re-applies this tab's proposal as a normal edit.
      if (choice === 'mine') {
        await writeRecord(tx, ctx, current, {
          entityType: current.entityType,
          id: current.id,
          payload: local.payload,
          designOf: local,
          destination: current.destination,
          ...(current.entityType === CANVAS_BOARD ? { syncPayload: changedBoardPayload(local.payload as BoardPayload, current.payload as BoardPayload) } : { boardId: (local.payload as { boardId: string }).boardId }),
        });
      } else if (choice === 'restore-copy') {
        throw new Error(`conflict_choice_unsupported: ${choice}`);
      }
      await tx.putConflict({ ...conflict, resolvedAt: stamp });
      return;
    }
    await tx.acknowledge((await heldEventsOf(tx, local)).map((event) => event.eventId));
    // Every choice answers for a write the server refused too: it says nothing about the row any more.
    await settleRefusedWrites(tx, current);
    const remoteDeleted = Boolean(remote.deletedAt);

    if (choice === 'theirs') {
      // A board takes the server's fields only: its device-only header fields (viewport, role, …) are this device's own.
      const payload = current.entityType === CANVAS_BOARD && !remoteDeleted
        ? withServerBoardFields(current.payload as BoardPayload, remote.payload)
        : remote.payload;
      await tx.put({ ...current, version: current.version + 1, baseVersion: current.version, updatedAt: stamp, payload, ...(remoteDeleted ? { deletedAt: stamp } : { deletedAt: undefined }), provenance: serverProvenance(remote.provenance) }, current.version);
      await tx.putMapping({ destination: current.destination, entityType: current.entityType, clientEntityId: current.id, serverId: current.id, serverVersion: remote.version });
    } else if (choice === 'mine' && !remoteDeleted) {
      await rebaseOntoServer(tx, current, remote, stamp);
    } else {
      // restore-copy (and `mine` against a delete, which can only mean this): the edit lives on under a new id.
      const copyId = (ctx.newId ?? (() => crypto.randomUUID()))();
      const boardId = (current.payload as { boardId: string }).boardId;
      await tx.put({ ...current, version: current.version + 1, baseVersion: current.version, updatedAt: stamp, deletedAt: stamp, provenance: serverProvenance() }, current.version);
      await writeRecord<ObjectPayload | EdgePayload>(tx, ctx, undefined, {
        entityType: current.entityType,
        id: copyId,
        payload: current.payload as ObjectPayload | EdgePayload,
        designOf: current,
        destination: current.destination,
        boardId,
      });
    }
    await tx.putConflict({ ...conflict, resolvedAt: stamp });
  });
}
