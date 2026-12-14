import { expect, it, vi } from "vitest";
import { runWorkspaceScan, type WorkspaceScanPorts } from "./workspaceScanRun";

it("regression: rescan completes only after its symbol refresh has finished", async () => {
  let release!: () => void;
  let scanned!: () => void;
  const symbols = new Promise<void>(resolve => { release = resolve; });
  const scannedRoot = new Promise<void>(resolve => { scanned = resolve; });
  const published = vi.fn(async () => undefined);
  const ports = {
    root: () => "/ws", registerWorkspace: vi.fn(), refreshSymbolIndex: () => symbols,
    policyResolved: async () => undefined, key: async () => "test-key", resolveRoute: vi.fn(),
    noModelReason: () => "no_local_model", promptNoModel: vi.fn(), error: vi.fn(), info: vi.fn(),
    syncAllowed: () => true, afterScan: published, scan: async () => ({ grounding: "source" }), setGrounding: scanned,
    withProgress: (_label: string, work: () => Promise<void>) => work(),
  } as unknown as WorkspaceScanPorts;
  let finished = false;
  const scan = runWorkspaceScan(ports, true).then(() => { finished = true; });
  await scannedRoot;
  await Promise.resolve();
  expect(finished).toBe(false);
  expect(published).not.toHaveBeenCalled();
  release();
  await scan;
  expect(finished).toBe(true);
  expect(published).toHaveBeenCalledOnce();
});
