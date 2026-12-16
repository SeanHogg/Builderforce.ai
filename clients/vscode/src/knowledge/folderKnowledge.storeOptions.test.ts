/**
 * memory 2026.10.103's store options: the folder store's `onError` reaches the knowledge log (a recovered failure is never
 * silent), and it never throws back into the store.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

type StoreOpts = { onError?(err: unknown): void };
const opened = vi.hoisted(() => ({ opts: [] as StoreOpts[] }));

vi.mock("@builderforce/agent-tools/node-knowledge-store", () => ({
  nodeKnowledgeStore: (_folder: string, opts: StoreOpts) => {
    opened.opts.push(opts);
    return { store: { batched: async (work: (flush: () => Promise<void>) => Promise<unknown>) => work(async () => undefined) }, persistence: {}, formatNewer: false, close: () => undefined };
  },
  migrateLegacyKnowledge: async () => undefined,
  sweepPreimages: async () => 0,
}));
vi.mock("@builderforce/agent-tools/knowledge", () => ({ forgetRootPorts: () => undefined }));
vi.mock("./knowledgeReplica", () => ({ disposeReplicas: async () => undefined }));

import { closeFolderKnowledge, folderKnowledge } from "./folderKnowledge";

afterEach(async () => {
  opened.opts.length = 0;
  vi.restoreAllMocks();
  await closeFolderKnowledge();
});

describe("folderKnowledge store options", () => {
  it("regression: the store's onError reports to the knowledge log's error seam", () => {
    const log = { info: vi.fn(), error: vi.fn() };
    folderKnowledge("/w", log);
    expect(opened.opts).toHaveLength(1);
    const failure = new Error("checkpoint failed");
    opened.opts[0]!.onError!(failure);
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("/w"), failure);
  });

  it("regression: with no error log the failure still reaches the console, and onError never throws", () => {
    const console_ = vi.spyOn(console, "error").mockImplementation(() => undefined);
    folderKnowledge("/v");
    const failure = new Error("changedElsewhere failed");
    expect(() => opened.opts[0]!.onError!(failure)).not.toThrow();
    expect(console_).toHaveBeenCalledWith(expect.stringContaining("/v"), failure);
  });
});
