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
import { chatTouchedPathsReader } from "./runChatTouchedPaths";

const baseInput = { serverChatId: null, request: "fix it", memory: false };
const ports = (reader?: Parameters<typeof editorRunSetupPorts>[5]) =>
  editorRunSetupPorts({} as never, () => "/repo", {} as never, undefined, undefined, reader);

describe("run setup passes the chat's own changed files into the context pack", () => {
  beforeEach(() => buildContextPack.mockReset().mockResolvedValue(undefined));

  it("regression: the run setup passes the chat's own changed files into the context pack", async () => {
    const reader = vi.fn(async () => ["src/a.ts"]);
    await ports(reader).contextPack({ ...baseInput, chatId: 7 });
    expect(reader).toHaveBeenCalledWith(7);
    expect(buildContextPack.mock.calls[0]![1]).toMatchObject({ chatTouchedPaths: ["src/a.ts"] });
    expect(buildContextPack.mock.calls[0]![1]).not.toHaveProperty("chatId");
  });

  it("omits chatTouchedPaths when no reader is given or it answers nothing", async () => {
    await ports().contextPack({ ...baseInput, chatId: 7 });
    await ports(async () => undefined).contextPack({ ...baseInput, chatId: 7 });
    for (const call of buildContextPack.mock.calls) expect(call[1]).not.toHaveProperty("chatTouchedPaths");
  });

  it("the reader reports a failed read and falls back to undefined", async () => {
    const log = vi.fn();
    const read = chatTouchedPathsReader({
      store: {} as never,
      clientIdFor: async () => { throw new Error("store closed"); },
      scope: () => undefined,
      log,
    });
    await expect(read(3)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("store closed"));
  });

  it("the reader answers undefined for an unknown chat id", async () => {
    const read = chatTouchedPathsReader({ store: {} as never, clientIdFor: async () => null, scope: () => undefined, log: vi.fn() });
    await expect(read(undefined)).resolves.toBeUndefined();
    await expect(read(3)).resolves.toBeUndefined();
  });
});
