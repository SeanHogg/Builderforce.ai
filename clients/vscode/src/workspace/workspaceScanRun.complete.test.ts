import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { afterWorkspaceScan } from "./workspaceFactsSync";
import { runWorkspaceScan, type WorkspaceScanPorts } from "./workspaceScanRun";
import { workspaceSymbolIndex } from "./workspaceSymbols";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn<() => Promise<void>>(),
  files: vi.fn(async () => []),
  project: vi.fn<() => { id: number; name: string }>(),
  remember: vi.fn(async (_secrets: unknown, _projectId: number) => ({ ok: true })),
}));
vi.mock("./workspaceSymbols", () => ({ workspaceSymbolIndex: () => ({ refresh: mocks.refresh, filesUnder: mocks.files }) }));
vi.mock("../project/projectState", () => ({ getSelectedProject: mocks.project }));
vi.mock("../bfApi", () => ({ rememberProjectFact: mocks.remember, forgetProjectFact: vi.fn() }));
vi.mock("../memory/grounding", () => ({ invalidateStableGrounding: vi.fn() }));

it("regression: rescan shares its single symbol refresh with fact publication and captures the project before waiting", async () => {
  const root = await mkdtemp(join(tmpdir(), "bf-explicit-rescan-"));
  let release!: () => void;
  let scanned!: () => void;
  const symbols = new Promise<void>(resolve => { release = resolve; });
  const scannedRoot = new Promise<void>(resolve => { scanned = resolve; });
  mocks.refresh.mockReturnValue(symbols);
  mocks.project.mockReturnValue({ id: 7, name: "First project" });
  const publish = vi.fn(afterWorkspaceScan.bind(undefined, {} as never));
  const ports = {
    root: () => root, registerWorkspace: vi.fn(), refreshSymbolIndex: (dir: string) => workspaceSymbolIndex(dir).refresh(),
    policyResolved: async () => undefined, key: async () => "test-key", resolveRoute: vi.fn(),
    noModelReason: () => "no_local_model", promptNoModel: vi.fn(), error: vi.fn(), info: vi.fn(),
    syncAllowed: () => true, afterScan: publish,
    scan: async () => ({ grounding: "source", manifests: [], overview: "Example workspace" }), setGrounding: scanned,
    withProgress: (_label: string, work: () => Promise<void>) => work(),
  } as unknown as WorkspaceScanPorts;
  let finished = false;
  const scan = runWorkspaceScan(ports, true).then(() => { finished = true; });
  try {
    await scannedRoot;
    expect(finished).toBe(false);
    expect(mocks.project).toHaveBeenCalledOnce();
    expect(mocks.remember).not.toHaveBeenCalled();
    mocks.project.mockReturnValue({ id: 99, name: "Next project" });
    release();
    await scan;
    expect(finished).toBe(true);
    expect(publish).toHaveBeenCalledOnce();
    await publish.mock.results[0]!.value;
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect(mocks.files).toHaveBeenCalledOnce();
    expect(new Set(mocks.remember.mock.calls.map(([, id]) => id))).toEqual(new Set([7]));
  } finally {
    release();
    await scan;
    await publish.mock.results[0]?.value;
    await rm(root, { recursive: true, force: true });
  }
});
