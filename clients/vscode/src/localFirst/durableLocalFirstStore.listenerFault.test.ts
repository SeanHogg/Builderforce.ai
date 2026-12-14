import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { newLocalRecord } from "@builderforce/local-first";
import { createDurableLocalFirstStore } from "./durableLocalFirstStore";
import type { JournalStageTiming } from "./localFirstJournalTypes";

const directories: string[] = [];

async function directory(): Promise<string> {
  const created = await mkdtemp(nodePath.join(tmpdir(), "bf-durable-listener-"));
  directories.push(created);
  return created;
}

const ticket = (id: string) => newLocalRecord({ id, entityType: "ticket", payload: { title: id }, deviceId: "device-1" });

afterEach(async () => {
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("a store listener that throws", { timeout: 30_000 }, () => {
  it("regression: does not fail the writer's commit, the frame is still fsynced, and the fault is reported", async () => {
    const root = await directory();
    const errors: unknown[] = [];
    const timings: JournalStageTiming[] = [];
    const store = createDurableLocalFirstStore(root, {
      onBackgroundError: (error) => errors.push(error),
      onStageTiming: (timing) => timings.push(timing),
    });
    await store.transact(async (tx) => { await tx.put(ticket("warm")); });
    const fault = new Error("listener boom");
    const seen: unknown[] = [];
    store.subscribe(() => { throw fault; });
    store.subscribe((change) => { seen.push(change); }); // a later listener is still told
    timings.length = 0;

    await expect(store.transact(async (tx) => { await tx.put(ticket("after")); })).resolves.toBeUndefined();

    expect(errors).toEqual([fault]);
    expect(seen).toHaveLength(1);
    // The commit point ran for this transaction's frame (before: a throw skipped the batch's fsync).
    expect(timings.some((timing) => timing.stage === "commit.fsync")).toBe(true);
    const reopened = createDurableLocalFirstStore(root);
    expect(await reopened.read(async (tx) => (await tx.list("ticket")).map((row) => row.id).sort())).toEqual(["after", "warm"]);
  });
});
