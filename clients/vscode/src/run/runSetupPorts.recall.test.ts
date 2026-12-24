import { describe, expect, it, vi } from "vitest";

const { logLine } = vi.hoisted(() => ({ logLine: vi.fn() }));
const recallSource = { recall: async () => [] };
const editorRecallSource = vi.fn((_root: () => string, _opts: { report: (e: unknown) => void }) => recallSource);
vi.mock("../contextPack/editorRecallSource", () => ({
  editorRecallSource: (root: () => string, opts: { report: (e: unknown) => void }) => editorRecallSource(root, opts),
}));
vi.mock("../contextPack/buildContextPack", () => ({ buildContextPack: async () => undefined }));
vi.mock("../contextPack/preSearchSource", () => ({
  preSearchOnce: () => Promise.resolve(undefined),
  withPreSearch: (pack: Promise<unknown>) => pack,
}));
vi.mock("../contextPack/requestSymbols", () => ({ requestSymbolLookup: () => ({ find: () => [] }) }));
vi.mock("../workspace/workspaceSymbols", () => ({ workspaceSymbolIndex: () => ({}) }));
vi.mock("../prefetch/editorPrefetchPort", () => ({ editorPrefetchPort: () => ({}) }));
vi.mock("../knowledge/knowledgeRows", () => ({ editorKnowledgeRowsHost: () => ({}) }));
vi.mock("../contextPack/byoPreflight", () => ({ byoPreflight: async () => undefined }));
vi.mock("../tools/localShellJobs", () => ({ killRunJobs: async () => undefined }));
vi.mock("../git/gitApi", () => ({ runGit: async () => "" }));
vi.mock("../git/gitContext", () => ({ parseRemoteUrl: () => undefined }));
vi.mock("../workspace/workspaceCheckouts", () => ({ isCheckout: () => false, listCheckouts: () => [] }));
vi.mock("../project/projectRepositories", () => ({ listProjectRepositories: async () => [] }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine }));

import { editorRunSetupPorts } from "./runSetupPorts";

describe("editorRunSetupPorts — knowledge recall", () => {
  it("regression: the editor binds the recall port over the run's workspace root (the VSIX run's BrainRunRequest.recall)", () => {
    const workspaceRoot = () => "/repo";
    const ports = editorRunSetupPorts({} as never, workspaceRoot, {} as never);
    expect(ports.recall).toBe(recallSource);
    expect(editorRecallSource).toHaveBeenCalledWith(workspaceRoot, expect.objectContaining({ report: expect.any(Function) }));
  });

  it("regression: a failed recall is reported to the output log, never swallowed", () => {
    editorRunSetupPorts({} as never, () => "/repo", {} as never);
    const opts = editorRecallSource.mock.calls.at(-1)?.[1];
    opts?.report(new Error("index gone"));
    expect(logLine).toHaveBeenCalledWith(expect.stringContaining("index gone"));
  });
});
