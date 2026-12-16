/**
 * The sweep's unreadable-manifest report reaches the editor's sweep log. `collectExtracted` sets its `log` as the store's
 * `onUnreadableManifest`, which agent-tools' `manifestHashes` AND `sweepExtracted` (its per-batch re-reads) fall back to:
 * before, the keep-set read reported a bad row but the sweep's own re-reads still swallowed it.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

type Reporter = ((error: unknown) => void) | undefined;

const { persistence, unreadable, sweptWith } = vi.hoisted(() => ({
  persistence: { formatNewer: false, onUnreadableManifest: undefined as Reporter },
  unreadable: new Error('knowledge manifest row "knowledge:broken" is unreadable'),
  sweptWith: { reporter: undefined as Reporter },
}));

vi.mock("@builderforce/agent-tools/node-knowledge-store", () => ({
  // Each stands in for the agent-tools fallback: no onError argument ⇒ the store's onUnreadableManifest.
  sweepExtracted: vi.fn(async (p: { onUnreadableManifest: Reporter }) => { sweptWith.reporter = p.onUnreadableManifest; p.onUnreadableManifest?.(unreadable); return 0; }),
  manifestHashes: vi.fn(async (p: { onUnreadableManifest: Reporter }, onError?: Reporter) => { (onError ?? p.onUnreadableManifest)?.(unreadable); return new Set<string>(); }),
  vacuumSpace: () => ({ ok: true, fileBytes: 0, freeBytes: 0, neededBytes: 0 }),
}));
vi.mock("./folderKnowledge", () => ({ folderKnowledge: () => ({ persistence }) }));

import { collectExtracted } from "./extractedSweep";

const log = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  persistence.onUnreadableManifest = undefined;
  sweptWith.reporter = undefined;
});

describe("collectExtracted: an unreadable manifest row", () => {
  it("regression: is logged through the sweep's log, and the sweep still runs", async () => {
    expect(await collectExtracted({ folderPath: "/w", log })).toBe(0);
    expect(log).toHaveBeenCalledWith("extract cache sweep: unreadable manifest row", unreadable);
  });

  it("regression: the sweep itself (its per-batch re-reads) gets a reporter, not only the keep-set read", async () => {
    await collectExtracted({ folderPath: "/w", log });
    expect(sweptWith.reporter).toBeTypeOf("function");
    // One report from the keep-set read, one from the sweep: both reach the log.
    expect(log.mock.calls.filter(([what]) => what === "extract cache sweep: unreadable manifest row")).toHaveLength(2);
  });
});
