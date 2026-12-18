/**
 * The folder store's write-ahead log is checkpointed in the knowledge-file worker, never inside a COMMIT on the extension host
 * (Release run 50183571650). The store gets the worker as its runner. Before a close, which would otherwise copy the whole
 * log on this thread, the log is checkpointed off it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

type StoreOpts = { onError?(err: unknown): void; checkpointRunner?: (dir: string) => Promise<unknown> };
const state = vi.hoisted(() => ({ opts: [] as StoreOpts[], order: [] as string[] }));

vi.mock("@builderforce/agent-tools/node-knowledge-store", () => ({
  nodeKnowledgeStore: (_folder: string, opts: StoreOpts) => {
    state.opts.push(opts);
    return {
      store: { batched: async (work: (flush: () => Promise<void>) => Promise<unknown>) => work(async () => undefined) },
      persistence: {},
      formatNewer: false,
      checkpointWal: async () => { state.order.push("checkpoint"); },
      close: () => { state.order.push("close"); },
    };
  },
  migrateLegacyKnowledge: async () => undefined,
  sweepPreimages: async () => 0,
}));
vi.mock("@builderforce/agent-tools/knowledge", () => ({ forgetRootPorts: () => undefined }));
vi.mock("./knowledgeReplica", () => ({ disposeReplicas: async () => undefined }));
const checkpointInWorker = vi.hoisted(() => vi.fn(async () => ({ ran: true })));
vi.mock("./vacuumWorker", () => ({ checkpointInWorker }));

import { closeFolderKnowledge, folderKnowledge } from "./folderKnowledge";

afterEach(async () => {
  await closeFolderKnowledge();
  state.opts.length = 0;
  state.order.length = 0;
  checkpointInWorker.mockClear();
});

describe("folderKnowledge WAL checkpoint", () => {
  it("regression: the store's checkpoint runner is the knowledge-file worker", async () => {
    folderKnowledge("/w", { info: vi.fn() });
    expect(state.opts[0]?.checkpointRunner).toBeTypeOf("function");
    await state.opts[0]!.checkpointRunner!("/w");
    expect(checkpointInWorker).toHaveBeenCalledWith("/w");
  });

  it("regression: a close checkpoints the log off this thread first", async () => {
    folderKnowledge("/v", { info: vi.fn() });
    await closeFolderKnowledge();
    expect(state.order).toEqual(["checkpoint", "close"]);
  });
});
