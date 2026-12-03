import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The guard's default memento reads `knowledgeSyncStatus` (the editor's workspace state); every test here passes its own seams.
vi.mock("./knowledgeSyncStatus", () => ({ hostMemento: () => undefined }));

import {
  forgetL3Guards, l3CrashGuard, l3InFlightKey, l3QuarantineKey, L3_QUARANTINED_KEY, quarantinedL3Roots, type L3GuardMemento, type L3InFlight, type L3QuarantineRecord,
} from "./l3CrashGuard";
import { leftoverSentinels, recoverLeftoverSentinels } from "./l3SentinelRecovery";
import { forgetHostStopped, noteHostStopped, wasHostStopped } from "./review/hostStopped";

const store = new Map<string, unknown>();
const memento: L3GuardMemento = {
  keys: () => [...store.keys()],
  get: <T>(k: string) => store.get(k) as T | undefined,
  update: async (k, v) => { if (v === undefined) store.delete(k); else store.set(k, v); },
};
const NOW = 1_800_000_000_000;
const seams = { memento: () => memento, now: () => NOW, log: () => undefined };

beforeEach(() => { store.clear(); forgetL3Guards(); forgetHostStopped(); });
afterEach(() => { store.clear(); forgetL3Guards(); forgetHostStopped(); });

describe("leftoverSentinels", () => {
  it("lists only the in-flight sentinels, with their start time", () => {
    store.set(l3InFlightKey("vscode:f-1"), { sha: null, startedAt: 111 } satisfies L3InFlight);
    store.set(l3InFlightKey("vscode:f-2"), { sha: "abc", startedAt: 222 } satisfies L3InFlight);
    store.set("builderforce.knowledge.l3Quarantined", ["x"]);
    store.set("something.else", 1);
    expect(leftoverSentinels(memento)).toEqual([{ rootId: "vscode:f-1", startedAt: 111 }, { rootId: "vscode:f-2", startedAt: 222 }]);
  });

  it("is empty for a state that cannot list its keys", () => {
    expect(leftoverSentinels({ get: () => undefined, update: async () => undefined })).toEqual([]);
  });
});

describe("the activation recovery", () => {
  it("regression: a leftover l3InFlight sentinel is converted to a quarantine entry at activation, not overwritten by the next begin", async () => {
    const rootId = "vscode:f-93e05ed08ccc007b";
    store.set(l3InFlightKey(rootId), { sha: null, startedAt: NOW - 120_000, where: "c:/code/agentic" } satisfies L3InFlight);

    expect(await recoverLeftoverSentinels(memento, seams)).toEqual([rootId]);

    // The quarantine record and the listing the retry command reads exist, the sentinel is gone.
    const record = store.get(l3QuarantineKey(rootId)) as L3QuarantineRecord;
    expect(record).toMatchObject({ reason: "host-died", sha: null, at: NOW - 120_000, where: "c:/code/agentic" });
    expect(record.until).toBeGreaterThan(NOW);
    expect(store.get(L3_QUARANTINED_KEY)).toEqual([rootId]);
    expect(store.has(l3InFlightKey(rootId))).toBe(false);
    expect((await quarantinedL3Roots(() => true, seams)).map((q) => q.rootId)).toEqual([rootId]);
  });

  it("a pass that begins afterwards is refused by that quarantine", async () => {
    const rootId = "vscode:f-1";
    store.set(l3InFlightKey(rootId), { sha: "abc", startedAt: NOW - 1000 } satisfies L3InFlight);
    await recoverLeftoverSentinels(memento, seams);
    await expect(l3CrashGuard(rootId, seams).begin("abc")).rejects.toThrow(/l3_quarantined/);
  });

  it("notes each root as a host that stopped, for the run store's decision, before the sentinel is cleared", async () => {
    store.set(l3InFlightKey("vscode:f-1"), { sha: null, startedAt: 5_000 } satisfies L3InFlight);
    await recoverLeftoverSentinels(memento, seams);
    expect(wasHostStopped("vscode:f-1", 6_000)).toBe(true);
    expect(wasHostStopped("vscode:f-1", 4_999)).toBe(false); // it stopped updating before the pass began: not that host's death
    expect(wasHostStopped("vscode:f-2", 6_000)).toBe(false);
  });

  it("does nothing when no sentinel is left (a clean shutdown clears them)", async () => {
    expect(await recoverLeftoverSentinels(memento, seams)).toEqual([]);
    expect(store.size).toBe(0);
  });
});

describe("wasHostStopped", () => {
  it("holds a sub-folder root (`<folder root id>:<rel>`) by its folder's sentinel", () => {
    noteHostStopped("vscode:f-1", 10);
    expect(wasHostStopped("vscode:f-1:packages/a", 20)).toBe(true);
    expect(wasHostStopped("vscode:f-10", 20)).toBe(false);
  });
});
