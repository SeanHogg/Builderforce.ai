import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryLocalFirstStore, newLocalRecord, type LocalFirstStore } from "@builderforce/local-first";
import { USAGE_PARTITION, type RunUsageValue } from "@seanhogg/builderforce-brain-embedded";
import type { DurableLocalFirstStore } from "./durableLocalFirstStoreContract";
import { foldRetiredUsage, scheduleUsageFold, scheduleUsageUpkeep } from "./localFirstUsageUpkeep";

const DEVICE = "d1";
const NOW = new Date("2026-12-02T00:00:00.000Z");

const row = (id: string, at: string, chat = "chat-1") =>
  newLocalRecord<RunUsageValue>({
    id, entityType: "usage", deviceId: DEVICE, occurredAt: at,
    payload: {
      clientEventId: id, clientChatId: chat, runKey: 1, model: "openai/gpt-x", route: "gateway",
      promptTokens: 10, completionTokens: 5, cacheReadTokens: 0, cacheCreationTokens: 0, at,
    },
  });

/** A partitioned in-memory store with two old rows and one recent one, shaped like the durable store's contract. */
async function seeded(): Promise<{ store: DurableLocalFirstStore; release: ReturnType<typeof vi.fn>; rows: () => Promise<RunUsageValue[]> }> {
  const memory: LocalFirstStore = createMemoryLocalFirstStore(undefined, { partitions: [USAGE_PARTITION] });
  await memory.transact(async (tx) => {
    await tx.put(row("old-1", "2026-10-01T10:00:00.000Z"));
    await tx.put(row("old-2", "2026-10-01T11:00:00.000Z"));
    await tx.put(row("new-1", "2026-11-30T10:00:00.000Z"));
  });
  const release = vi.fn();
  const store = Object.assign(memory, { releasePartitions: release }) as unknown as DurableLocalFirstStore;
  const rows = () => memory.read(async (tx) => {
    const found: RunUsageValue[] = [];
    await tx.scan<RunUsageValue>("usage", (record) => { found.push(record.payload); });
    return found;
  });
  return { store, release, rows };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the usage upkeep (AE-G077)", () => {
  it("foldRetiredUsage folds the rows older than the retention window and releases the usage partitions", async () => {
    const { store, release, rows } = await seeded();
    expect(await foldRetiredUsage(store, DEVICE, NOW)).toBe(2);
    const after = await rows();
    expect(after.filter((value) => !value.fold).map((value) => value.clientEventId)).toEqual(["new-1"]);
    expect(after.filter((value) => value.fold)).toHaveLength(1);
    expect(release).toHaveBeenCalledWith("usage");
  });

  it("scheduleUsageFold reports what it folded, after its delay", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const { store } = await seeded();
    const lines: string[] = [];
    scheduleUsageFold(store, DEVICE, (line) => lines.push(line), 50);
    await vi.advanceTimersByTimeAsync(60);
    await vi.waitFor(() => expect(lines.join("\n")).toContain("folded 2 usage rows"));
  });

  it("regression: scheduleUsageUpkeep schedules nothing while the promotion flag is OFF", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const { store, rows } = await seeded();
    const lines: string[] = [];
    expect(scheduleUsageUpkeep(store, DEVICE, (line) => lines.push(line), { enabled: false, delayMs: 10 })).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(lines).toEqual([]);
    expect((await rows()).filter((value) => value.fold)).toHaveLength(0);
  });

  it("regression: scheduleUsageUpkeep folds when the flag is ON", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const { store, rows } = await seeded();
    const lines: string[] = [];
    expect(scheduleUsageUpkeep(store, DEVICE, (line) => lines.push(line), { enabled: true, delayMs: 10 })).toBeDefined();
    await vi.advanceTimersByTimeAsync(20);
    await vi.waitFor(async () => expect((await rows()).filter((value) => value.fold)).toHaveLength(1));
  });
});
