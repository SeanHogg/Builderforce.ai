import { afterEach, describe, expect, it } from "vitest";
import type { KnowledgeFiles } from "@builderforce/agent-tools/knowledge";
import type { KnowledgeStoredRun } from "../knowledgeProtocol";
import { forgetHostStopped, noteHostStopped } from "./hostStopped";
import { listRuns, getRun } from "./reviewRuns";
import { createRunStore, RUN_STALE_MS } from "./reviewRunStore";

function memoryFiles(): KnowledgeFiles {
  const files = new Map<string, string>();
  return {
    read: async (name) => files.get(name),
    write: async (name, text) => { files.set(name, text); },
    rename: async (from, to) => { files.set(to, files.get(from)!); files.delete(from); },
    remove: async (name) => { files.delete(name); },
    list: async (folder) => [...files.keys()].filter((k) => k.startsWith(`${folder}/`)).map((k) => k.slice(folder.length + 1)),
  };
}

/** A record the dead host left `running`: no outcome, no end, last updated at `updatedAt`. */
const runningOf = (id: string, root: string, updatedAt: number): KnowledgeStoredRun => ({
  id, root, kind: "review", startedAt: updatedAt - 60_000, updatedAt, phases: [], lanes: [], steps: [], failures: [],
});

const CLOCK = 10_000_000;
const UPDATED = CLOCK - RUN_STALE_MS - 1_000;

afterEach(() => { forgetHostStopped(); });

describe("an interrupted run's cause", () => {
  it("regression: a run left running by a host that died reads back as interrupted with the cause host-stopped, decided from the L3 sentinel", async () => {
    const files = memoryFiles();
    // The activation recovery noted the sentinel of the root the dead host was analysing (its pass began before the last update).
    noteHostStopped("vscode:f-1", UPDATED - 30_000);
    const store = createRunStore(files, { now: () => CLOCK, hostStopped: (run) => run.updatedAt >= UPDATED - 30_000 && run.root === "vscode:f-1" });
    await store.save(runningOf("r1", "vscode:f-1", UPDATED));

    const run = await store.get("r1");
    expect(run).toMatchObject({ outcome: "interrupted", interruptedCause: "host-stopped", endedAt: UPDATED });
    expect((await store.list("vscode:f-1"))[0]).toMatchObject({ outcome: "interrupted", interruptedCause: "host-stopped" });
  });

  it("regression: the process's own run reader (getRun, listRuns) takes the cause from the sentinel note", async () => {
    const files = memoryFiles();
    await createRunStore(files, { now: () => CLOCK }).save(runningOf("r1", "vscode:f-1", UPDATED));
    // Real clock: the record is far in the past, so it is stale; a note for the same root, begun before its last update, names the cause.
    noteHostStopped("vscode:f-1", UPDATED - 1);
    expect(await getRun([files], "r1")).toMatchObject({ outcome: "interrupted", interruptedCause: "host-stopped" });
    expect((await listRuns(files, "vscode:f-1"))[0]).toMatchObject({ outcome: "interrupted", interruptedCause: "host-stopped" });
  });

  it("an interrupted run with no sentinel for its root carries no cause (a window that simply closed)", async () => {
    const files = memoryFiles();
    noteHostStopped("vscode:other", 1);
    const store = createRunStore(files, { now: () => CLOCK, hostStopped: () => false });
    await store.save(runningOf("r1", "vscode:f-1", UPDATED));
    const run = await store.get("r1");
    expect(run?.outcome).toBe("interrupted");
    expect(run?.interruptedCause).toBeUndefined();
    expect((await getRun([files], "r1"))?.interruptedCause).toBeUndefined();
  });

  it("a finished run never gets a cause, whatever the sentinel says", async () => {
    const files = memoryFiles();
    noteHostStopped("vscode:f-1", 0);
    await createRunStore(files, { now: () => CLOCK }).save({ ...runningOf("r1", "vscode:f-1", UPDATED), outcome: "done", endedAt: UPDATED });
    expect((await getRun([files], "r1"))?.interruptedCause).toBeUndefined();
  });
});
