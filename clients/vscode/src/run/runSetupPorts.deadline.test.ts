import { beforeEach, describe, expect, it, vi } from "vitest";

const buildContextPack = vi.fn();
vi.mock("../contextPack/buildContextPack", () => ({
  buildContextPack: (...args: unknown[]) => buildContextPack(...args),
}));
vi.mock("@builderforce/agent-tools/prefetch", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  CONTEXT_PREFETCH_BUDGET_MS: 100,
}));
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
vi.mock("../diagnostics/errorReporter", () => ({ logLine: () => undefined }));

import { editorRunSetupPorts } from "./runSetupPorts";

const baseInput = { serverChatId: null, request: "fix it", memory: false, chatId: 7 };
const ports = (reader?: Parameters<typeof editorRunSetupPorts>[5]) =>
  editorRunSetupPorts({} as never, () => "/repo", {} as never, undefined, undefined, reader);

describe("run setup context pack deadline", () => {
  beforeEach(() => buildContextPack.mockReset().mockResolvedValue(undefined));

  it("regression: the touched-paths read and the pack share ONE deadline, the pack gets what the read left", async () => {
    const slow = async () => { await new Promise((resolve) => setTimeout(resolve, 60)); return ["src/a.ts"]; };
    await ports(slow).contextPack(baseInput);
    const remaining = buildContextPack.mock.calls[0]![2] as number;
    expect(remaining).toBeLessThanOrEqual(45);
    expect(remaining).toBeGreaterThanOrEqual(0);
  });

  it("regression: a read that never answers leaves the pack no more than the deadline in total", async () => {
    const never = () => new Promise<readonly string[] | undefined>(() => undefined);
    await ports(never).contextPack(baseInput);
    expect(buildContextPack.mock.calls[0]![2] as number).toBeLessThanOrEqual(10);
  });

  it("without a reader the pack keeps the whole deadline", async () => {
    await ports().contextPack(baseInput);
    expect(buildContextPack.mock.calls[0]![2] as number).toBeGreaterThan(90);
  });
});
