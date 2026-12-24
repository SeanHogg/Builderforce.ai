/**
 * OWN-G010 — the on-prem binding of the run's knowledge recall port: the workspace's knowledge index,
 * lazily, only when one exists, never over a host's own port.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContextSource, RecallSource } from "@builderforce/agent-run";
import { existingWorkspaceIndex, onPremRecallSource, withOnPremRecall } from "./onPremRecall.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const index = (hits: Array<{ id: string; path?: string; meta?: { text?: string; label?: string } }>) => ({ recall: vi.fn(async () => ({ hits })) });

describe("onPremRecallSource", () => {
  it("reads the workspace index lazily, once per run", async () => {
    const workspace = index([{ id: "src:local:x::docs/a.md", path: "docs/a.md", meta: { text: "Refunds take 30 days." } }]);
    const indexOf = vi.fn(() => workspace);
    const source = onPremRecallSource("/repo", indexOf);
    expect(indexOf).not.toHaveBeenCalled();
    const request = { query: "refunds", limit: 8 };
    expect(await source.recall(request)).toEqual([{ text: "Refunds take 30 days.", source: "docs/a.md" }]);
    await source.recall(request);
    expect(indexOf).toHaveBeenCalledWith("/repo");
    expect(workspace.recall).toHaveBeenCalledTimes(1);
  });

  it("answers no knowledge for a workspace with no index, and for a failing one", async () => {
    expect(await onPremRecallSource("/repo", () => undefined).recall({ query: "q", limit: 8 })).toEqual([]);
    const failing = { recall: async () => { throw new Error("corrupt index"); } };
    expect(await onPremRecallSource("/repo", () => failing).recall({ query: "q", limit: 8 })).toEqual([]);
  });

  it("never opens (and so never seeds) an index in a folder that has none", () => {
    const dir = mkdtempSync(join(tmpdir(), "onprem-recall-"));
    dirs.push(dir);
    expect(existingWorkspaceIndex(dir)).toBeUndefined();
  });
});

describe("withOnPremRecall", () => {
  const empty: ContextSource = { pack: () => ({ focus: [], facts: [], recall: [] }) };

  it("binds the workspace port onto the host pack", () => {
    const port: RecallSource = { recall: async () => [] };
    const bound = withOnPremRecall(empty, "/repo", port);
    expect(bound.recall).toBe(port);
    expect(bound.pack).toBe(empty.pack);
  });

  it("regression: a host that bound its own port keeps it", () => {
    const own: RecallSource = { recall: async () => [] };
    const host: ContextSource = { ...empty, recall: own };
    expect(withOnPremRecall(host, "/repo", { recall: async () => [] })).toBe(host);
  });
});
