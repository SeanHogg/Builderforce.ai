import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPairingStateStore } from "./pairing-state.js";

type Pending = { requestId: string; ts: number };
type Paired = { id: string; approvedAtMs: number };

let baseDir = "";

beforeEach(async () => {
  baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-pairing-state-"));
});

afterEach(async () => {
  await fs.rm(baseDir, { recursive: true, force: true });
});

describe("createPairingStateStore", () => {
  it("starts empty and round-trips through its own pending / paired files", async () => {
    const store = createPairingStateStore<Pending, Paired>("things");
    const state = await store.loadState(baseDir);
    expect(state).toEqual({ pendingById: {}, pairedById: {} });

    state.pendingById.r1 = { requestId: "r1", ts: Date.now() };
    state.pairedById.a = { id: "a", approvedAtMs: 1 };
    await store.persistState(state, baseDir);

    expect(await store.loadState(baseDir)).toEqual(state);
    const paired = await fs.readFile(path.join(baseDir, "things", "paired.json"), "utf8");
    expect(JSON.parse(paired)).toEqual({ a: { id: "a", approvedAtMs: 1 } });
    const other = createPairingStateStore<Pending, Paired>("others");
    expect((await other.loadState(baseDir)).pairedById).toEqual({});
  });

  it("drops pending requests older than five minutes and lists newest first", async () => {
    const store = createPairingStateStore<Pending, Paired>("things");
    const now = Date.now();
    await store.persistState(
      {
        pendingById: {
          stale: { requestId: "stale", ts: now - 6 * 60_000 },
          older: { requestId: "older", ts: now - 60_000 },
          newer: { requestId: "newer", ts: now },
        },
        pairedById: { a: { id: "a", approvedAtMs: 1 }, b: { id: "b", approvedAtMs: 2 } },
      },
      baseDir,
    );
    const list = await store.listPairing(baseDir);
    expect(list.pending.map((entry) => entry.requestId)).toEqual(["newer", "older"]);
    expect(list.paired.map((entry) => entry.id)).toEqual(["b", "a"]);
  });
});
