/**
 * DAILY AGGREGATES of the run usage ledger (AE-G077). A usage row is ~1 KB and a long-lived store holds tens of
 * thousands of them, read only for sums (a chat's spend, the savings fold). Rows older than the retention window
 * are folded into ONE row per chat, day, model, route, saving kind, destination and imported-ness, whose token
 * and saving fields are the SUMS of the rows it replaces, whose `fold` carries the counts readers add per row
 * (`usageCountsOf`) and whose `foldFigures` carry the SUM of each row's own priced figures (`ledgerSpend.ts`
 * `rowFigures`: platform cost, BYO valuation, trim / recall / cache nets, each rounded per row). A reader adds
 * those instead of re-pricing summed tokens, so the spend a chat shows does not move when its rows fold — at the
 * price book of the fold; a later release's book does not reprice an aggregate.
 *
 * What is NOT folded: a row whose individual identity something still needs. Only an IMPORTED mapping settles a
 * row the platform could ever see: a local or BYO call stays raw until the platform has imported it (a sync event
 * or a mapping names its `clientEventId`), so an unbound row (sync never enabled) never folds. A gateway call and
 * an avoided call are never synced, so they fold at once. What an aggregate drops is attribution only (run id,
 * role, pipeline route), which the 30-day route report never reaches back to.
 *
 * Only the chats that HAVE something to fold are opened: they are chosen from the stubs (a stub's ordinal is its
 * row's time, so no partition loads to find them), one transaction per chat, and each chat's partition is
 * released right after its commit, so the heap holds one chat's rows at a time. The aggregate is written and its
 * rows deleted in ONE commit, so a crash leaves either the rows or their aggregate, never neither and never both.
 * The aggregate's id is a function of its group, so a later fold of the same day merges into it (idempotent,
 * re-runnable).
 */

import {
  destinationKey,
  isImported,
  isLiveOwnStub,
  isOwnRecord,
  newLocalRecord,
  type LocalFirstStore,
  type LocalFirstTransaction,
  type LocalRecord,
} from '@builderforce/local-first';
import { snapshotPriceBook, type PriceBook } from '@builderforce/model-catalog';
import type { SliceValue } from '@builderforce/spend-contract';
import { USAGE_FOLD_ID_PREFIX, releasePartitionsOf, scanChatUsage, scanStubsOrRows } from './records';
import { rowFigures } from './ledgerSpend';
import { usageCountsOf, type FoldFigures, type RunUsageValue } from './usageLedger';

/** The one-day granularity of an aggregate. */
const dayOf = (at: string): string => at.slice(0, 10);

/** The aggregate row's id: a pure function of the group, so a re-fold lands on the same row. */
export const usageFoldId = (parts: { chatId: string; day: string; model: string; route: string; savings: string; destination: string; imported: boolean }): string =>
  `${USAGE_FOLD_ID_PREFIX}${[parts.chatId, parts.day, parts.model, parts.route, parts.savings, parts.destination, parts.imported ? 'imported' : 'local'].join('|')}`;

/** The sum of the optional counters: absent stays absent, so an aggregate has the shape of a raw row. */
const sumOptional = (a: number | undefined, b: number | undefined): number | undefined =>
  a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0);

const NO_VALUE: SliceValue = { yourKeyMc: 0, trimMc: 0, recallMc: 0, cacheNetMc: 0 };

const addValues = (a: SliceValue, b: SliceValue): SliceValue => ({
  yourKeyMc: a.yourKeyMc + b.yourKeyMc,
  trimMc: a.trimMc + b.trimMc,
  recallMc: a.recallMc + b.recallMc,
  cacheNetMc: a.cacheNetMc + b.cacheNetMc,
});

/** One row's priced figures: an aggregate's own, a raw row's from the shared `rowFigures`. */
const figuresOf = (row: RunUsageValue, book: PriceBook): { costMc: number; value: SliceValue } =>
  row.foldFigures ?? rowFigures(row, book);

export interface AggregateOptions {
  /** The price book the rows' figures are computed at (default: this release's snapshot). */
  book?: PriceBook;
  /** The destination key of the group (every row of a group shares it). */
  destinationKey?: string;
}

/** One group's payload with `next` added in. `base` is the group's aggregate so far (a raw row starts a group). */
export function addToAggregate(base: RunUsageValue | undefined, next: RunUsageValue, id: string, options: AggregateOptions = {}): RunUsageValue {
  const counts = usageCountsOf(next);
  const figures = figuresOf(next, options.book ?? snapshotPriceBook());
  const savedPrompt = sumOptional(base?.savedPrompt, next.savedPrompt);
  const savedCompletion = sumOptional(base?.savedCompletion, next.savedCompletion);
  const savedCostMc = sumOptional(base?.savedCostMc, next.savedCostMc);
  const recallPrompt = sumOptional(base?.recallPrompt, next.recallPrompt);
  const foldFigures: FoldFigures = {
    costMc: (base?.foldFigures?.costMc ?? 0) + figures.costMc,
    value: addValues(base?.foldFigures?.value ?? NO_VALUE, figures.value),
    destinationKey: options.destinationKey ?? base?.foldFigures?.destinationKey ?? next.foldFigures?.destinationKey ?? destinationKey({ kind: 'unbound' }),
  };
  return {
    clientEventId: id,
    clientChatId: next.clientChatId,
    runKey: 0,
    model: next.model,
    route: next.route,
    ...(next.savingsSource ? { savingsSource: next.savingsSource } : {}),
    promptTokens: (base?.promptTokens ?? 0) + next.promptTokens,
    completionTokens: (base?.completionTokens ?? 0) + next.completionTokens,
    cacheReadTokens: (base?.cacheReadTokens ?? 0) + next.cacheReadTokens,
    cacheCreationTokens: (base?.cacheCreationTokens ?? 0) + next.cacheCreationTokens,
    ...(savedPrompt !== undefined ? { savedPrompt } : {}),
    ...(savedCompletion !== undefined ? { savedCompletion } : {}),
    ...(savedCostMc !== undefined ? { savedCostMc } : {}),
    ...(recallPrompt !== undefined ? { recallPrompt } : {}),
    // The latest call's time: the paid route of a chat is read from its latest priced call.
    at: base && base.at > next.at ? base.at : next.at,
    fold: {
      day: dayOf(next.at),
      calls: (base?.fold?.calls ?? 0) + counts.calls,
      cacheCalls: (base?.fold?.cacheCalls ?? 0) + counts.cacheCalls,
      rows: (base?.fold?.rows ?? 0) + counts.rows,
      // Every row of a group shares it (it is part of the group's id); `foldChatUsage` states it from the mapping.
      imported: base?.fold?.imported ?? next.fold?.imported ?? false,
    },
    foldFigures,
  };
}

/** Whether nothing needs this row's own identity any more (see the module note). */
async function isSettled(tx: LocalFirstTransaction, row: Readonly<LocalRecord<RunUsageValue>>): Promise<{ settled: boolean; imported: boolean }> {
  const value = row.payload;
  if (value.route === 'gateway' || value.savingsSource === 'deterministic') return { settled: true, imported: false };
  if (row.destination.kind !== 'bound') return { settled: false, imported: false };
  const imported = isImported(await tx.mapping('usage', value.clientEventId, row.destination));
  return { settled: imported, imported };
}

/** Fold one chat's rows older than `cut` (an ISO instant). Returns the raw rows folded. Runs inside the caller's transaction. */
export async function foldChatUsage(
  tx: LocalFirstTransaction,
  deviceId: string,
  clientChatId: string,
  cut: string,
  book: PriceBook = snapshotPriceBook(),
): Promise<number> {
  const candidates: Array<Readonly<LocalRecord<RunUsageValue>>> = [];
  await scanChatUsage(tx, deviceId, clientChatId, (row) => {
    // An aggregate is already folded; a row inside the window is still raw.
    if (!row.payload.fold && row.payload.at < cut) candidates.push(row);
  });
  const groups = new Map<string, { id: string; rows: Array<Readonly<LocalRecord<RunUsageValue>>>; imported: boolean; destination: string }>();
  for (const row of candidates) {
    const state = await isSettled(tx, row);
    if (!state.settled) continue;
    const destination = destinationKey(row.destination);
    const id = usageFoldId({
      chatId: clientChatId,
      day: dayOf(row.payload.at),
      model: row.payload.model,
      route: row.payload.route,
      savings: row.payload.savingsSource ?? '',
      destination,
      imported: state.imported,
    });
    const group = groups.get(id);
    if (group) group.rows.push(row);
    else groups.set(id, { id, rows: [row], imported: state.imported, destination });
  }
  let folded = 0;
  for (const { id, rows, imported, destination } of groups.values()) {
    const existing = await tx.get<RunUsageValue>('usage', id);
    let aggregate = existing?.payload;
    for (const row of rows) aggregate = addToAggregate(aggregate, row.payload, id, { book, destinationKey: destination });
    const payload: RunUsageValue = { ...aggregate!, fold: { ...aggregate!.fold!, imported } };
    const first = rows[0]!;
    const record = newLocalRecord<RunUsageValue>({
      id, entityType: 'usage', payload, deviceId, destination: first.destination, occurredAt: existing?.occurredAt ?? payload.at,
    });
    const updatedAt = new Date().toISOString();
    await tx.put(existing ? { ...record, version: existing.version + 1, updatedAt } : record, existing?.version);
    for (const row of rows) await tx.delete('usage', row.id);
    folded += rows.length;
  }
  return folded;
}

/**
 * The client ids of the chats that hold a RAW usage row older than `cutoff`: the only chats a fold has anything to
 * do for. From the stubs when the store has them (their ordinal is the row's time; loads nothing — an aggregate's
 * stub is skipped, a stub with no ordinal is kept), else one scan of the rows (a store that does not partition usage).
 */
export async function chatsWithOldUsage(store: LocalFirstStore, deviceId: string, cutoff: Date): Promise<string[]> {
  const cut = cutoff.toISOString();
  const cutMs = cutoff.getTime();
  return store.read(async (tx) => {
    const chats = new Set<string>();
    await scanStubsOrRows<RunUsageValue>(
      tx,
      'usage',
      (stub) => {
        if (stub.id.startsWith(USAGE_FOLD_ID_PREFIX) || !isLiveOwnStub(stub, deviceId)) return;
        if (stub.ordinal === undefined || stub.ordinal < cutMs) chats.add(String(stub.home));
      },
      (row) => {
        if (isOwnRecord(row as LocalRecord, deviceId) && !row.payload.fold && row.payload.at < cut) chats.add(row.payload.clientChatId);
      },
    );
    return [...chats];
  });
}

/**
 * Fold every chat's usage rows older than `cutoff` into daily aggregates, one commit per chat (only chats with
 * something to fold are transacted) and that chat's partition released right after its commit. Returns the raw
 * rows folded.
 */
export async function foldUsageBefore(store: LocalFirstStore, deviceId: string, cutoff: Date, book: PriceBook = snapshotPriceBook()): Promise<number> {
  const cut = cutoff.toISOString();
  let folded = 0;
  for (const chatId of await chatsWithOldUsage(store, deviceId, cutoff)) {
    try {
      folded += await store.transact((tx) => foldChatUsage(tx, deviceId, chatId, cut, book));
    } finally {
      releasePartitionsOf(store, 'usage');
    }
  }
  return folded;
}
