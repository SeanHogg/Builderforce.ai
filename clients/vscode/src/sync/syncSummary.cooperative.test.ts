import { expect, it, vi } from "vitest";
import { readSyncSummary } from "./syncSummary";

it("regression: a large status repaint yields between receipts and still reports the newest push", async () => {
  const receipts = Array.from({ length: 1024 }, (_, i) => ({
    eventId: String(i), status: "accepted" as const, receivedAt: new Date(1_000_000 + i).toISOString(),
  }));
  const pause = vi.fn(async () => undefined);
  const summary = await readSyncSummary({
    facts: async () => ({ events: [], receipts, conflicts: [] }), mode: () => "hybrid",
    destination: () => undefined, lastPullAt: async () => undefined,
  }, pause);
  expect(summary.lastPushAt).toBe(receipts.at(-1)?.receivedAt);
  expect(pause).toHaveBeenCalledTimes(receipts.length);
});
