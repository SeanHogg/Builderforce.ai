import { beforeEach, describe, expect, it, vi } from "vitest";

const clipboard = vi.hoisted(() => ({ writeText: vi.fn(async () => undefined) }));
vi.mock("vscode", () => ({
  env: { clipboard },
  window: { setStatusBarMessage: vi.fn(), showOpenDialog: vi.fn(async () => undefined) },
  l10n: { t: (message: string) => message },
}));
const api = vi.hoisted(() => ({ canManageActiveWorkspace: vi.fn(async () => true), invalidateProjectEvermind: vi.fn(), projectEvermindHooks: vi.fn(() => ({})) }));
vi.mock("../bfApi", () => api);
vi.mock("../gateway/gateway", () => ({ SECRET_KEY: "key" }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => undefined }));
vi.mock("../memory/memoryImport", () => ({ compactMemoryFiles: vi.fn(), compactionTargets: vi.fn(() => []), readMemorySource: vi.fn() }));
vi.mock("../auth/chatAccount", () => ({ chatAccountDestination: () => undefined }));
vi.mock("../localFirst/localFirstStore", () => ({ localBrainApplication: vi.fn() }));
vi.mock("../platform/platformPolicy", () => ({ platformPolicy: () => ({ allows: () => false }) }));

import { EvermindPlace } from "./evermindPlace";

function setup(key: string | undefined) {
  const link = { post: vi.fn(), respond: vi.fn() };
  return { link, place: new EvermindPlace({ secrets: { get: async () => key } } as never, link) };
}

describe("the project's models in the World", () => {
  beforeEach(() => { api.canManageActiveWorkspace.mockClear(); api.invalidateProjectEvermind.mockClear(); });

  it("leaves every other message to the rest of the panel", async () => {
    const { place, link } = setup("k");
    await expect(place.handle({ type: "run.start" })).resolves.toBe(false);
    expect(link.respond).not.toHaveBeenCalled();
  });

  it("opens the write controls only to a signed-in manager", async () => {
    const signedOut = setup(undefined);
    await signedOut.place.handle({ type: "evermind.access", id: "1" });
    expect(signedOut.link.respond).toHaveBeenCalledWith("1", true, { canManage: false });
    expect(api.canManageActiveWorkspace).not.toHaveBeenCalled();
    const manager = setup("k");
    await manager.place.handle({ type: "evermind.access", id: "2" });
    expect(manager.link.respond).toHaveBeenCalledWith("2", true, { canManage: true });
  });

  it("drops the cached model before the page reads it again", async () => {
    const { place, link } = setup("k");
    await place.handle({ type: "evermind.refresh" });
    expect(api.invalidateProjectEvermind).toHaveBeenCalledOnce();
    expect(link.post).toHaveBeenCalledWith({ type: "refresh" });
  });

  it("copies the diagnostics through the editor's clipboard", async () => {
    const { place, link } = setup("k");
    await place.handle({ type: "evermind.copyText", id: "3", text: "report" });
    expect(clipboard.writeText).toHaveBeenCalledWith("report");
    expect(link.respond).toHaveBeenCalledWith("3", true, null, undefined);
  });
});
