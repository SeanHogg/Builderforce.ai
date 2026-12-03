import { afterEach, describe, expect, it, vi } from "vitest";
import type { KnowledgeFiles } from "@builderforce/agent-tools/knowledge";
import type { KnowledgeStoredRun } from "../knowledgeProtocol";
import { forgetHostStopped, wasHostStopped } from "./hostStopped";
import { createRunStore, RUN_STALE_MS } from "./reviewRunStore";
import { l3InFlightKey, type L3InFlight, type L3GuardMemento } from "../l3CrashGuard";
import { leftoverSentinels, recoverLeftoverSentinels } from "../l3SentinelRecovery";

vi.mock("../knowledgeSyncStatus", () => ({ hostMemento: () => undefined }));

function memoryFiles(): KnowledgeFiles & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    read: async (name) => data.get(name),
    write: async (name, text) => { data.set(name, text); },
    rename: async (from, to) => { data.set(to, data.get(from)!); data.delete(from); },
    remove: async (name) => { data.delete(name); },
    list: async (folder) => [...data.keys()].filter((k) => k.startsWith(`${folder}/`)).map((k) => k.slice(folder.length + 1)),
  };
}

const runningOf = (id: string, root: string, updatedAt: number): KnowledgeStoredRun => ({
  id, root, kind: "review", startedAt: updatedAt - 60_000, updatedAt, phases: [], lanes: [], steps: [], failures: [],
});

const CLOCK = 10_000_000;
const UPDATED = CLOCK - RUN_STALE_MS - 1_000;

afterEach(() => { forgetHostStopped(); });

describe("a host-stopped settlement is persisted", () => {
  it("regression: the cause is written into the run file the first time it is settled, so it survives a reload (no sentinel any more)", async () => {
    const files = memoryFiles();
    const before = createRunStore(files, { now: () => CLOCK, hostStopped: () => true });
    await before.save(runningOf("r1", "vscode:f-1", UPDATED));
    expect(await before.get("r1")).toMatchObject({ outcome: "interrupted", interruptedCause: "host-stopped" });
    await before.idle();

    // After the reload the sentinel is gone: a store with no `hostStopped` seam still reads the cause back, from the file.
    const stored = JSON.parse([...files.data].find(([k]) => k.endsWith("r1.json") && !k.endsWith(".index.json"))![1]) as KnowledgeStoredRun;
    expect(stored).toMatchObject({ outcome: "interrupted", interruptedCause: "host-stopped", endedAt: UPDATED });
    const after = createRunStore(files, { now: () => CLOCK + 5 * 60_000 });
    expect(await after.get("r1")).toMatchObject({ outcome: "interrupted", interruptedCause: "host-stopped" });
    expect((await after.list("vscode:f-1"))[0]).toMatchObject({ interruptedCause: "host-stopped" });
  });

  it("an interruption with no known cause is not written back (only the evidence-backed settlement is)", async () => {
    const files = memoryFiles();
    const store = createRunStore(files, { now: () => CLOCK, hostStopped: () => false });
    await store.save(runningOf("r1", "vscode:f-1", UPDATED));
    await store.get("r1");
    await store.idle();
    const file = [...files.data].find(([k]) => k.endsWith("r1.json") && !k.endsWith(".index.json"))![1];
    expect(JSON.parse(file)).not.toHaveProperty("outcome");
  });

  it("a write-back that fails is reported through onError and the read still answers interrupted", async () => {
    const files = memoryFiles();
    const onError = vi.fn();
    const store = createRunStore(files, { now: () => CLOCK, hostStopped: () => true, onError });
    await store.save(runningOf("r1", "vscode:f-1", UPDATED));
    files.write = async () => { throw new Error("disk full"); };
    expect(await store.get("r1")).toMatchObject({ interruptedCause: "host-stopped" });
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "disk full" })));
  });
});

describe("a sentinel without a numeric startedAt", () => {
  const store = new Map<string, unknown>();
  const memento: L3GuardMemento = {
    keys: () => [...store.keys()],
    get: <T>(k: string) => store.get(k) as T | undefined,
    update: async (k, v) => { if (v === undefined) store.delete(k); else store.set(k, v); },
  };

  it("regression: is not noted as a host that stopped (a time of 0 would match every run of the root), but is still quarantined", async () => {
    store.clear();
    store.set(l3InFlightKey("vscode:f-1"), { sha: null } as unknown as L3InFlight);
    expect(leftoverSentinels(memento)).toEqual([{ rootId: "vscode:f-1" }]);
    expect(await recoverLeftoverSentinels(memento, { memento: () => memento, now: () => 1, log: () => undefined })).toEqual(["vscode:f-1"]);
    expect(wasHostStopped("vscode:f-1", 5)).toBe(false);
    expect(store.has(l3InFlightKey("vscode:f-1"))).toBe(false);
  });

  it("regression: a leftover that cannot be adopted is told to onError, never skipped silently", async () => {
    store.clear();
    store.set(l3InFlightKey("vscode:f-9"), { sha: null, startedAt: 1 } satisfies L3InFlight);
    const onError = vi.fn();
    await recoverLeftoverSentinels(memento, { memento: () => { throw new Error("state locked"); }, now: () => 1, log: () => undefined }, onError);
    expect(onError).toHaveBeenCalledWith("vscode:f-9", expect.objectContaining({ message: "state locked" }));
  });

  it("a state write that fails inside the guard is told on the guard's log line, not swallowed", async () => {
    store.clear();
    store.set(l3InFlightKey("vscode:f-8"), { sha: null, startedAt: 1 } satisfies L3InFlight);
    const lines: string[] = [];
    const failing: L3GuardMemento = { ...memento, update: async () => { throw new Error("state locked"); } };
    await recoverLeftoverSentinels(failing, { memento: () => failing, now: () => 1, log: (l) => lines.push(l) });
    expect(lines.some((l) => l.includes("state locked"))).toBe(true);
  });
});
