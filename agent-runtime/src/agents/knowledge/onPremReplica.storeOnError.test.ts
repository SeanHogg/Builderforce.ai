/**
 * The on-prem folder store hears of every failure it recovers from on its own (a failed checkpoint, a failed changed-elsewhere
 * check): `nodeKnowledgeStore` gets an `onError` that logs through the knowledge area's `logDebug`, never a silent store.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

const { storeCalls, logDebug } = vi.hoisted(() => ({
  storeCalls: [] as Array<{ root: string; opts: { onError?: (err: unknown) => void } | undefined }>,
  logDebug: vi.fn(),
}));

vi.mock("../../logger.js", () => ({ logDebug }));
vi.mock("@builderforce/agent-tools/node-knowledge-store.js", () => ({
  nodeKnowledgeStore: (root: string, opts?: { onError?: (err: unknown) => void }) => {
    storeCalls.push({ root, opts });
    return { store: {}, manifest: {}, hashCache: {}, close: () => undefined };
  },
  migrateLegacyKnowledge: async () => undefined,
}));
// The root's store is opened at once (the real `rootStore` opens it lazily, on first use).
vi.mock("@builderforce/agent-tools/knowledge/index.js", () => ({
  createReplicaHost: vi.fn(),
  dirtyFileName: (rootId: string) => `${rootId}.dirty.json`,
  forgetRootPorts: vi.fn(),
  migratingRootFiles: (files: unknown) => files,
  queuedRootIdOf: () => undefined,
  rootManifest: () => ({}),
  rootStore: (_rootId: string, open: () => unknown) => open(),
}));
vi.mock("@seanhogg/builderforce-memory/knowledge", () => ({ deferredHashCache: (open: () => unknown) => ({ open }) }));
vi.mock("./containerKnowledgeFs.js", () => ({ containerKnowledgeFiles: () => ({}) }));

import { closeOnPremManifests, onPremRootPorts } from "./onPremReplica.js";

afterEach(() => {
  closeOnPremManifests();
  storeCalls.length = 0;
  logDebug.mockClear();
});

describe("onPremReplica: the folder store's onError", () => {
  it("regression: the folder store is opened with an onError", () => {
    onPremRootPorts("/ws", "root-a", undefined);
    expect(storeCalls).toHaveLength(1);
    expect(storeCalls[0]!.root).toBe("/ws");
    expect(storeCalls[0]!.opts?.onError).toBeTypeOf("function");
  });

  it("regression: a failure the store recovers from is logged through the knowledge logger", () => {
    onPremRootPorts("/ws", "root-a", undefined);
    storeCalls[0]!.opts!.onError!(new Error("checkpoint failed: SQLITE_BUSY"));
    expect(logDebug).toHaveBeenCalledTimes(1);
    const line = String(logDebug.mock.calls[0]![0]);
    expect(line).toContain("[knowledge]");
    expect(line).toContain("/ws");
    expect(line).toContain("checkpoint failed: SQLITE_BUSY");
  });
});
