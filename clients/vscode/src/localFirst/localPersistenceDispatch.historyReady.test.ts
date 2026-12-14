import { describe, expect, it } from "vitest";
import { awaitHistoryReadable } from "./localPersistenceDispatch";

/** A store whose state lands in memory when the test says so (`readWhenLoaded` is held until then). */
function openingStore() {
  let land!: () => void;
  let fail!: (error: Error) => void;
  const loaded = new Promise<void>((resolve, reject) => { land = resolve; fail = reject; });
  return {
    store: { readWhenLoaded: async (work: () => Promise<boolean>) => { await loaded; return work(); } },
    land: () => land(),
    fail: (error: Error) => fail(error),
  };
}

describe("regression: local.historyReady answers only once the store's state is in memory", () => {
  it("does not answer while the store is still opening, then answers ok", async () => {
    const opening = openingStore();
    let answered = false;
    const answer = awaitHistoryReadable(opening.store).then((value) => { answered = true; return value; });
    await Promise.resolve();
    await Promise.resolve();
    expect(answered).toBe(false);
    opening.land();
    await expect(answer).resolves.toEqual({ ok: true, result: true });
  });

  it("answers a failed open as a refusal naming the error, never a hang", async () => {
    const opening = openingStore();
    const answer = awaitHistoryReadable(opening.store);
    opening.fail(new Error("journal is unreadable"));
    await expect(answer).resolves.toEqual({ ok: false, error: "journal is unreadable" });
  });
});
