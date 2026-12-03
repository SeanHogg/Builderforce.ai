/**
 * The usage fold on a REAL durable partitioned store (AE-G077 review): the fold's commits, the partition release
 * after each chat, a flush and a reopen — what the in-memory fold tests cannot show.
 */

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { newLocalRecord } from "@builderforce/local-first";
import type { RunUsageValue } from "@seanhogg/builderforce-brain-embedded";
import { createDurableLocalFirstStore, type DurableLocalFirstStore } from "./durableLocalFirstStore";
import { VSIX_PARTITIONS } from "./localFirstPartitionRegistry";
import { foldRetiredUsage } from "./localFirstUsageUpkeep";

const DEVICE = "d1";
const NOW = new Date("2026-12-02T00:00:00.000Z");
const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const row = (id: string, at: string, chat: string, prompt: number) =>
  newLocalRecord<RunUsageValue>({
    id, entityType: "usage", deviceId: DEVICE, occurredAt: at,
    payload: {
      clientEventId: id, clientChatId: chat, runKey: 1, model: "openai/gpt-x", route: "gateway",
      promptTokens: prompt, completionTokens: 5, cacheReadTokens: 0, cacheCreationTokens: 0, at,
    },
  });

const readRows = (store: DurableLocalFirstStore): Promise<RunUsageValue[]> =>
  store.read(async (tx) => {
    const found: RunUsageValue[] = [];
    await tx.scan<RunUsageValue>("usage", (record) => { found.push(structuredClone(record.payload)); });
    return found;
  });

const promptSum = (rows: readonly RunUsageValue[]): number => rows.reduce((sum, value) => sum + value.promptTokens, 0);

describe("the usage fold on a durable partitioned store", { timeout: 30_000 }, () => {
  it("regression: folded aggregates survive a flush and a reopen, with the same sums, one aggregate per chat and day", async () => {
    const root = await mkdtemp(nodePath.join(tmpdir(), "bf-usage-fold-"));
    directories.push(root);
    const open = () => createDurableLocalFirstStore(root, { partitions: VSIX_PARTITIONS, partitionPromotion: true });
    const store = open();
    await store.transact(async (tx) => {
      await tx.put(row("a1", "2026-10-01T10:00:00.000Z", "chat-1", 100));
      await tx.put(row("a2", "2026-10-01T11:00:00.000Z", "chat-1", 200));
      await tx.put(row("a3", "2026-10-02T11:00:00.000Z", "chat-1", 300));
      await tx.put(row("b1", "2026-10-01T09:00:00.000Z", "chat-2", 400));
      await tx.put(row("recent", "2026-11-30T09:00:00.000Z", "chat-1", 50));
    });
    const before = promptSum(await readRows(store));

    expect(await foldRetiredUsage(store, DEVICE, NOW)).toBe(4);
    await store.flush();

    const reopened = open();
    const after = await readRows(reopened);
    expect(promptSum(after)).toBe(before);
    expect(after.filter((value) => !value.fold).map((value) => value.clientEventId)).toEqual(["recent"]);
    expect(after.filter((value) => value.fold)).toHaveLength(3); // chat-1 day 1, chat-1 day 2, chat-2 day 1
    expect(after.filter((value) => value.fold).reduce((sum, value) => sum + (value.fold?.rows ?? 0), 0)).toBe(4);

    // A second fold on the reopened store finds nothing left to do.
    expect(await foldRetiredUsage(reopened, DEVICE, NOW)).toBe(0);
  });
});
