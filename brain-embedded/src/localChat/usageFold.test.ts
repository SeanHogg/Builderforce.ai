import { describe, expect, it } from 'vitest';
import {
  createMemoryLocalFirstStore,
  newLocalRecord,
  type EntityDestination,
  type LocalFirstStore,
  type LocalRecord,
} from '@builderforce/local-first';
import { USAGE_PARTITION, scanLive } from './records';
import { importedUsageIds, usageRowsByChat } from './ledgerSpend';
import type { RunUsageValue } from './usageLedger';
import { addToAggregate, foldUsageBefore, usageFoldId } from './usageFold';

const DEVICE = 'device-a';
const CHAT = 'chat-1';
const BOUND: EntityDestination = { kind: 'bound', platformInstance: 'https://example.test', tenantId: '1' };
const NOW = new Date('2026-12-02T00:00:00.000Z');
const CUTOFF = new Date(NOW.getTime() - 30 * 86_400_000);

const usage = (id: string, at: string, over: Partial<RunUsageValue> = {}, destination: EntityDestination = { kind: 'unbound' }): LocalRecord<RunUsageValue> =>
  newLocalRecord<RunUsageValue>({
    id, entityType: 'usage', deviceId: DEVICE, destination, occurredAt: at,
    payload: {
      clientEventId: id, clientChatId: CHAT, runKey: 1, model: 'm1', route: 'gateway',
      promptTokens: 100, completionTokens: 50, cacheReadTokens: 0, cacheCreationTokens: 0, at, ...over,
    },
  });

const rowsOf = async (store: LocalFirstStore): Promise<RunUsageValue[]> =>
  store.read(async (tx) => {
    const rows: RunUsageValue[] = [];
    await scanLive<RunUsageValue>(tx, 'usage', DEVICE, (row) => { rows.push(structuredClone(row.payload)); });
    return rows;
  });

/** What every reader of the ledger sums: tokens, savings, calls and rows (an aggregate carries its own counts). */
const totals = (rows: readonly RunUsageValue[]) => {
  const sum = { prompt: 0, completion: 0, cacheRead: 0, cacheCreation: 0, savedPrompt: 0, savedCompletion: 0, savedCostMc: 0, calls: 0, cacheCalls: 0, rows: 0 };
  for (const row of rows) {
    sum.prompt += row.promptTokens;
    sum.completion += row.completionTokens;
    sum.cacheRead += row.cacheReadTokens;
    sum.cacheCreation += row.cacheCreationTokens;
    sum.savedPrompt += row.savedPrompt ?? 0;
    sum.savedCompletion += row.savedCompletion ?? 0;
    sum.savedCostMc += row.savedCostMc ?? 0;
    sum.calls += row.fold ? row.fold.calls : row.savingsSource === 'deterministic' ? 0 : 1;
    sum.cacheCalls += row.fold ? row.fold.cacheCalls : row.cacheReadTokens > 0 ? 1 : 0;
    sum.rows += row.fold ? row.fold.rows : 1;
  }
  return sum;
};

async function seeded(): Promise<LocalFirstStore> {
  const store = createMemoryLocalFirstStore(undefined, { partitions: [USAGE_PARTITION] });
  await store.transact(async (tx) => {
    // Old gateway calls of one day and model: ONE aggregate.
    await tx.put(usage('u1', '2026-10-01T10:00:00.000Z', { cacheReadTokens: 20 }));
    await tx.put(usage('u2', '2026-10-01T11:00:00.000Z', { promptTokens: 10, completionTokens: 5 }));
    // Another day: its own aggregate.
    await tx.put(usage('u6', '2026-10-02T09:00:00.000Z', { promptTokens: 7, completionTokens: 3 }));
    // An old local call the platform imported: folds, keeping its imported-ness.
    await tx.put(usage('u3', '2026-10-01T12:00:00.000Z', { route: 'local', savingsSource: 'local_model', savedPrompt: 70, savedCompletion: 30, savedCostMc: 12 }, BOUND));
    await tx.putMapping({ destination: BOUND, entityType: 'usage', clientEntityId: 'u3', syncId: 3, serverId: '3', serverVersion: 1 } as never);
    // An old local call NOT yet imported: a sync event or mapping still names it, so it stays raw.
    await tx.put(usage('u4', '2026-10-01T13:00:00.000Z', { route: 'local' }, BOUND));
    // Inside the window: raw.
    await tx.put(usage('u5', '2026-11-30T10:00:00.000Z'));
  });
  return store;
}

describe('usage daily aggregates (AE-G077)', () => {
  it('regression: folding old usage keeps every sum its readers add, folds only settled rows, and is idempotent', async () => {
    const store = await seeded();
    const before = totals(await rowsOf(store));

    expect(await foldUsageBefore(store, DEVICE, CUTOFF)).toBe(4); // u1, u2, u6, u3
    const after = await rowsOf(store);
    expect(totals(after)).toEqual(before);
    // u4 (not imported) and u5 (in the window) are raw; the rest became one aggregate per group.
    expect(after.filter((row) => !row.fold).map((row) => row.clientEventId).sort()).toEqual(['u4', 'u5']);
    expect(after.filter((row) => row.fold)).toHaveLength(3);
    const dayOne = after.find((row) => row.clientEventId === usageFoldId({ chatId: CHAT, day: '2026-10-01', model: 'm1', route: 'gateway', savings: '', destination: 'unbound', imported: false }));
    expect(dayOne).toMatchObject({ promptTokens: 110, completionTokens: 55, cacheReadTokens: 20, fold: { calls: 2, cacheCalls: 1, rows: 2, imported: false, day: '2026-10-01' } });

    // A second pass finds nothing; a late row of the same group merges into the SAME aggregate.
    expect(await foldUsageBefore(store, DEVICE, CUTOFF)).toBe(0);
    await store.transact(async (tx) => { await tx.put(usage('u7', '2026-10-01T14:00:00.000Z', { promptTokens: 1, completionTokens: 1 })); });
    expect(await foldUsageBefore(store, DEVICE, CUTOFF)).toBe(1);
    const merged = await rowsOf(store);
    expect(merged.filter((row) => row.fold)).toHaveLength(3);
    expect(totals(merged)).toEqual({ ...before, prompt: before.prompt + 1, completion: before.completion + 1, calls: before.calls + 1, rows: before.rows + 1 });
  });

  it('regression: the imported aggregate still reads as imported, so a chat is not counted twice against the platform', async () => {
    const store = await seeded();
    await foldUsageBefore(store, DEVICE, CUTOFF);
    const ids = await store.read(async (tx) => {
      const rows = (await usageRowsByChat(tx, DEVICE, new Set([CHAT]))).get(CHAT) ?? [];
      return { rows, imported: await importedUsageIds(tx, rows, BOUND) };
    });
    const aggregate = ids.rows.find((row) => row.fold?.imported);
    expect(aggregate).toBeDefined();
    expect(ids.imported.has(aggregate!.clientEventId)).toBe(true);
    // The never-imported raw row and every gateway aggregate are not in the set.
    expect(ids.imported.has('u4')).toBe(false);
    expect([...ids.imported]).toEqual([aggregate!.clientEventId]);
  });

  it('addToAggregate sums the optional counters only when one side has them, and keeps the latest time', () => {
    const id = 'usage-fold:x';
    const one = addToAggregate(undefined, usage('a', '2026-10-01T01:00:00.000Z').payload, id);
    expect(one).not.toHaveProperty('savedPrompt');
    expect(one.fold).toEqual({ day: '2026-10-01', calls: 1, cacheCalls: 0, rows: 1, imported: false });
    const two = addToAggregate(one, usage('b', '2026-10-01T00:30:00.000Z', { savedPrompt: 5, cacheReadTokens: 3 }).payload, id);
    expect(two).toMatchObject({ promptTokens: 200, savedPrompt: 5, cacheReadTokens: 3, at: '2026-10-01T01:00:00.000Z', clientEventId: id });
    expect(two.fold).toMatchObject({ calls: 2, cacheCalls: 1, rows: 2 });
  });

  it('an avoided call folds as a row but not as a call', () => {
    const avoided = usage('d', '2026-10-01T01:00:00.000Z', { route: 'local', savingsSource: 'deterministic', promptTokens: 0, completionTokens: 0, savedPrompt: 9 }).payload;
    expect(addToAggregate(undefined, avoided, 'usage-fold:y').fold).toMatchObject({ calls: 0, rows: 1 });
  });
});
