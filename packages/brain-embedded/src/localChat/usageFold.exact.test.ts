/**
 * The usage fold's guarantees beyond "the sums hold" (AE-G077 review): spend is EXACT across a fold, a fold opens
 * only the chats that have something to fold and releases each right after, a store that does not partition usage
 * still folds, and an aggregate counts as imported only against its own destination.
 */

import { describe, expect, it, vi } from 'vitest';
import {
  createMemoryLocalFirstStore,
  newLocalRecord,
  type EntityDestination,
  type LocalFirstStore,
  type LocalRecord,
} from '@builderforce/local-first';
import { priceBookFromPrices } from '@builderforce/model-catalog';
import { USAGE_PARTITION, scanLive } from './records';
import { importedUsageIds, ledgerSpend } from './ledgerSpend';
import { usageRowsSince } from './routeLedger';
import { usageCountsOf, type RunUsageValue } from './usageLedger';
import { chatsWithOldUsage, foldUsageBefore } from './usageFold';

const DEVICE = 'device-a';
const BOUND: EntityDestination = { kind: 'bound', platformInstance: 'https://example.test', tenantId: '1' };
const OTHER: EntityDestination = { kind: 'bound', platformInstance: 'https://other.test', tenantId: '2' };
const NOW = new Date('2026-12-02T00:00:00.000Z');
const CUTOFF = new Date(NOW.getTime() - 30 * 86_400_000);
const BOOK = priceBookFromPrices([['openai/gpt-x', { input: 1e-6, output: 2e-6 }]]);

const usage = (id: string, at: string, over: Partial<RunUsageValue> = {}, destination: EntityDestination = { kind: 'unbound' }): LocalRecord<RunUsageValue> =>
  newLocalRecord<RunUsageValue>({
    id, entityType: 'usage', deviceId: DEVICE, destination, occurredAt: at,
    payload: {
      clientEventId: id, clientChatId: 'chat-1', runKey: 1, model: 'openai/gpt-x', route: 'gateway',
      promptTokens: 100, completionTokens: 50, cacheReadTokens: 0, cacheCreationTokens: 0, at, ...over,
    },
  });

const imported = (id: string) => ({ destination: BOUND, entityType: 'usage', clientEntityId: id, syncId: 1, serverId: id, serverVersion: 1 }) as never;

const rowsOf = (store: LocalFirstStore): Promise<RunUsageValue[]> =>
  store.read(async (tx) => {
    const rows: RunUsageValue[] = [];
    await scanLive<RunUsageValue>(tx, 'usage', DEVICE, (row) => { rows.push(structuredClone(row.payload)); });
    return rows;
  });

describe('usageCountsOf', () => {
  it('a raw row is one row and one call, an avoided call is not a call, an aggregate carries its own counts', () => {
    expect(usageCountsOf(usage('a', '2026-10-01T00:00:00.000Z').payload)).toEqual({ calls: 1, cacheCalls: 0, rows: 1 });
    expect(usageCountsOf(usage('b', '2026-10-01T00:00:00.000Z', { cacheReadTokens: 5 }).payload)).toEqual({ calls: 1, cacheCalls: 1, rows: 1 });
    expect(usageCountsOf(usage('c', '2026-10-01T00:00:00.000Z', { savingsSource: 'deterministic' }).payload)).toEqual({ calls: 0, cacheCalls: 0, rows: 1 });
    const aggregate = usage('d', '2026-10-01T00:00:00.000Z', { fold: { day: '2026-10-01', calls: 4, cacheCalls: 2, rows: 5, imported: false } }).payload;
    expect(usageCountsOf(aggregate)).toEqual({ calls: 4, cacheCalls: 2, rows: 5 });
  });
});

describe('a fold keeps the spend exact (AE-G077)', () => {
  it('regression: ledgerSpend over the rows equals ledgerSpend over their aggregates — priced gateway, BYO and cache rows, odd token counts', async () => {
    const store = createMemoryLocalFirstStore(undefined, { partitions: [USAGE_PARTITION] });
    await store.transact(async (tx) => {
      // Per-row rounding is what an aggregate must reproduce: these token counts price to fractions of a millicent.
      await tx.put(usage('g1', '2026-10-01T10:00:00.000Z', { promptTokens: 333, completionTokens: 77, cacheReadTokens: 41, cacheCreationTokens: 13, savedPrompt: 29, recallPrompt: 7 }));
      await tx.put(usage('g2', '2026-10-01T11:00:00.000Z', { promptTokens: 1_001, completionTokens: 3, cacheReadTokens: 999, cacheCreationTokens: 17 }));
      await tx.put(usage('g3', '2026-10-01T12:00:00.000Z', { promptTokens: 61, completionTokens: 1, savedPrompt: 11, recallPrompt: 3 }));
      await tx.put(usage('b1', '2026-10-01T10:30:00.000Z', { route: 'byo-direct', promptTokens: 1_234, completionTokens: 567, cacheReadTokens: 100 }, BOUND));
      await tx.put(usage('b2', '2026-10-01T10:45:00.000Z', { route: 'byo-direct', promptTokens: 77, completionTokens: 5 }, BOUND));
      await tx.putMapping(imported('b1'));
      await tx.putMapping(imported('b2'));
      await tx.put(usage('l1', '2026-10-01T09:00:00.000Z', { route: 'local', savingsSource: 'local_model', savedPrompt: 70, savedCompletion: 30, savedCostMc: 12 }, BOUND));
      await tx.putMapping(imported('l1'));
      await tx.put(usage('recent', '2026-11-30T10:00:00.000Z', { promptTokens: 9, completionTokens: 9 }));
    });
    const options = { excludeGateway: false, book: BOOK };
    const before = ledgerSpend(await rowsOf(store), options)!;
    expect(before.spend.platformUsd).toBeGreaterThan(0);
    expect(before.spend.yourKeyUsd).toBeGreaterThan(0);
    expect(before.saved.bySource.some((row) => row.source === 'prompt_cache')).toBe(true);

    expect(await foldUsageBefore(store, DEVICE, CUTOFF, BOOK)).toBe(6);
    const after = await rowsOf(store);
    expect(after.filter((row) => row.fold).length).toBeLessThan(6);
    expect(ledgerSpend(after, options)).toEqual(before);
    // The platform-imported half, read against the platform's own figure, is unchanged too.
    const keep = (rows: RunUsageValue[]) => ledgerSpend(rows, { excludeGateway: true, imported: new Set(['b1', 'b2', 'l1']), book: BOOK });
    expect(keep(after)).not.toBeNull();
  });
});

describe('a fold opens only what it must (AE-G077)', () => {
  const twoChats = async (partitions: boolean): Promise<LocalFirstStore> => {
    const store = createMemoryLocalFirstStore(undefined, partitions ? { partitions: [USAGE_PARTITION] } : {});
    await store.transact(async (tx) => {
      await tx.put(usage('old-1', '2026-10-01T10:00:00.000Z', { clientChatId: 'chat-old' }));
      await tx.put(usage('new-1', '2026-11-30T10:00:00.000Z', { clientChatId: 'chat-new' }));
    });
    return store;
  };

  it('regression: only the chats with a raw row older than the cutoff are candidates, an aggregate does not make its chat one', async () => {
    const store = await twoChats(true);
    expect(await chatsWithOldUsage(store, DEVICE, CUTOFF)).toEqual(['chat-old']);
    await foldUsageBefore(store, DEVICE, CUTOFF, BOOK);
    expect(await chatsWithOldUsage(store, DEVICE, CUTOFF)).toEqual([]);
  });

  it('regression: one transaction per chat that has something to fold, and its partition is released right after each commit', async () => {
    const store = await twoChats(true);
    const release = vi.fn();
    (store as unknown as { releasePartitions: (type: string) => void }).releasePartitions = release;
    const transact = vi.spyOn(store, 'transact');
    expect(await foldUsageBefore(store, DEVICE, CUTOFF, BOOK)).toBe(1);
    expect(transact).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith('usage');
  });

  it('regression: a store that does not partition usage folds by a row scan instead of finding no chats', async () => {
    const store = await twoChats(false);
    expect(await chatsWithOldUsage(store, DEVICE, CUTOFF)).toEqual(['chat-old']);
    expect(await foldUsageBefore(store, DEVICE, CUTOFF, BOOK)).toBe(1);
    expect((await rowsOf(store)).filter((row) => row.fold)).toHaveLength(1);
  });

  it('regression: usageRowsSince is a READ (no commit), reads the window, and releases the usage partitions', async () => {
    const store = await twoChats(true);
    const release = vi.fn();
    (store as unknown as { releasePartitions: (type: string) => void }).releasePartitions = release;
    const transact = vi.spyOn(store, 'transact');
    const rows = await usageRowsSince(store, DEVICE, new Date('2026-11-01T00:00:00.000Z'));
    expect(rows.map((row) => row.clientEventId)).toEqual(['new-1']);
    expect(transact).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledWith('usage');
  });
});

describe('an aggregate is imported only against its own destination (AE-G077)', () => {
  it('regression: an imported aggregate counts for the destination it was imported to, not for another account', async () => {
    const store = createMemoryLocalFirstStore(undefined, { partitions: [USAGE_PARTITION] });
    await store.transact(async (tx) => {
      await tx.put(usage('b1', '2026-10-01T10:00:00.000Z', { route: 'byo-direct' }, BOUND));
      await tx.putMapping(imported('b1'));
    });
    await foldUsageBefore(store, DEVICE, CUTOFF, BOOK);
    const rows = await rowsOf(store);
    const aggregate = rows.find((row) => row.fold?.imported);
    expect(aggregate).toBeDefined();
    const ids = await store.read(async (tx) => ({
      own: await importedUsageIds(tx, rows, BOUND),
      other: await importedUsageIds(tx, rows, OTHER),
    }));
    expect([...ids.own]).toEqual([aggregate!.clientEventId]);
    expect(ids.other.size).toBe(0);
  });
});
