/**
 * What the server's answers to one pushed batch do to the store, in the caller's ONE commit: each receipt is kept and counted, the row
 * it confirms is mapped (and what was written meanwhile rebased on it), and an event the server did not take is held or dead-lettered.
 */
import type { EntityDestination, JournalEvent, SyncReceipt } from './records.js';
import type { LocalFirstTransaction } from './store.js';
import { acknowledgeAccepted } from './acceptedWrites.js';
import { rebaseImportsOntoMapping, rebaseNewerWrites, settleRefusedCreate } from './journalRules.js';
import { nextHoldTransition } from './holdLimits.js';
import { isAlreadySatisfiedDelete, isPermanentRefusal } from './permanentRefusals.js';
import { countReceipt, type SyncSummary } from './syncSummary.js';
import { wireSyncId, type SyncCoordinatorOptions } from './syncProtocol.js';

/** The answers to one batch, by event, and where the batch went. */
export interface AnsweredBatch extends Pick<SyncCoordinatorOptions, 'refusedCreate'> {
  readonly destination: EntityDestination;
  readonly events: readonly JournalEvent[];
  readonly byEvent: ReadonlyMap<string, SyncReceipt>;
  readonly now: () => Date;
}

/** The server holds what the event wrote. */
const isTaken = ({ status }: SyncReceipt): boolean => status === 'accepted' || status === 'duplicate';

function receiptOf(event: JournalEvent, answered: SyncReceipt): SyncReceipt {
  // A delete the server refused only because its target is already gone is SETTLED: it is
  // recorded as a duplicate (the outcome already held), so it neither holds nor dead-letters.
  const settled = answered.status === 'rejected' && isAlreadySatisfiedDelete(event.entityType, event.operation, answered.detail);
  // The receipt names its record, so a status read never credits it to another one.
  return { ...answered, status: settled ? 'duplicate' : answered.status, entityType: event.entityType, clientEntityId: event.clientEntityId };
}

/**
 * The user kept editing while this was in flight. A NEWER pending import of the row would
 * collide with the mapping just written, so it becomes an update on that version; a
 * newer update / delete based on the version just advanced is rebased onto the new one.
 */
async function rebaseOntoAnswer(tx: LocalFirstTransaction, event: JournalEvent, receipt: SyncReceipt, serverVersion: number, batch: AnsweredBatch): Promise<void> {
  const { destination, byEvent, refusedCreate } = batch;
  if (event.operation === 'import' || event.operation === 'create') {
    // An import the server already holds (conflict) is itself rebased: it becomes the update.
    const alreadyImported = receipt.status === 'conflict' && receipt.detail === 'entity_already_imported';
    if (alreadyImported && event.operation === 'create') await settleRefusedCreate(tx, event, serverVersion, refusedCreate?.(event) ?? 'update');
    else await rebaseImportsOntoMapping(tx, { ...event, destination }, alreadyImported ? event.localSequence - 1 : event.localSequence, serverVersion);
  } else if (event.operation === 'update' && event.baseVersion !== undefined && isTaken(receipt)) {
    await rebaseNewerWrites(tx, { ...event, destination }, event.localSequence, event.baseVersion, serverVersion, byEvent);
  }
}

/**
 * A receipt with a server version means the server holds the row: the mapping is written
 * EVEN WITHOUT an integer id (a mirror / usage row is keyed by its UUID, or by nothing), or
 * the row would re-queue as an import forever. Its `syncId` is then null — never guessed.
 */
async function mapAnsweredRow(tx: LocalFirstTransaction, event: JournalEvent, receipt: SyncReceipt, batch: AnsweredBatch): Promise<void> {
  if (receipt.serverVersion === undefined) return;
  await tx.putMapping({
    destination: batch.destination,
    entityType: event.entityType,
    clientEntityId: event.clientEntityId,
    syncId: wireSyncId(receipt),
    ...(receipt.serverId ? { serverId: receipt.serverId } : {}),
    serverVersion: receipt.serverVersion,
  });
  await rebaseOntoAnswer(tx, event, receipt, receipt.serverVersion, batch);
}

/** An event the server did not take. One it took is left alone, and so is one with an answer this version does not know. */
async function holdOrDeadLetter(tx: LocalFirstTransaction, event: JournalEvent, { status, detail }: SyncReceipt, now: () => Date): Promise<void> {
  if (status !== 'dependency_pending' && status !== 'conflict' && status !== 'rejected') return;
  // A refusal no resend can fix is dead-lettered. Dependents are not: they are BLOCKED until replaced.
  if (status === 'rejected' && isPermanentRefusal(detail)) {
    await tx.deadLetter(event.eventId, detail ?? 'rejected', now().toISOString());
    return;
  }
  // Anything else (including an unknown refusal) is a HOLD, whose policy (fresh clock on a new kind, backoff, give-up age) is `holdLimits.ts`'s.
  const next = nextHoldTransition(event, status, detail, now());
  if (next.kind === 'dead_letter') await tx.deadLetter(event.eventId, next.reason, next.at);
  else await tx.hold(event.eventId, { ...next.hold, holdDetail: detail });
}

/** Settle every answered event of the batch. One without an answer stays pending, untouched. */
export async function settleReceipts(tx: LocalFirstTransaction, batch: AnsweredBatch, summary: SyncSummary): Promise<void> {
  const acknowledged: string[] = [];
  for (const event of batch.events) {
    const answered = batch.byEvent.get(event.eventId);
    if (!answered) continue;
    const receipt = receiptOf(event, answered);
    await tx.putReceipt(receipt);
    countReceipt(summary, receipt.status);
    await mapAnsweredRow(tx, event, receipt, batch);
    if (isTaken(receipt)) acknowledged.push(event.eventId);
    await holdOrDeadLetter(tx, event, receipt, batch.now);
  }
  await acknowledgeAccepted(tx, batch.events, acknowledged, batch.destination);
}
