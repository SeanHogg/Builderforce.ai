import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getModels: vi.fn(),
  getProjectEvermindHead: vi.fn(),
  log: vi.fn(),
  project: undefined as { id: number } | undefined,
  config: {} as Record<string, string>,
}));

vi.mock("vscode", () => ({
  EventEmitter: class {
    event = () => ({ dispose() {} });
    fire() {}
  },
  workspace: { getConfiguration: () => ({ get: (key: string) => mocks.config[key] }) },
}));
vi.mock("../bfApi", () => ({ getProjectEvermindHead: mocks.getProjectEvermindHead }));
vi.mock("../gateway/gateway", () => ({ getModels: mocks.getModels, isModelAllowed: () => true }));
vi.mock("../bfApi/platformHealth", () => ({ platformHealth: { state: () => "online" } }));
vi.mock("./localModels", () => ({ isLocalModelRef: (model: string) => model.startsWith("local/") }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => mocks.project }));
vi.mock("./roleModelPin", () => ({ NATIVE_RUN_ROLE: "coder", roleModelPin: () => undefined, explicitRoleModelPin: () => undefined, reviewModelPin: () => undefined }));
vi.mock("../host/hostLog", () => ({ hostLog: mocks.log }));

const fetchFailed = () => new TypeError("fetch failed");

describe("model resolution with BuilderForce unreachable", () => {
  beforeAll(async () => { await import("@seanhogg/builderforce-brain-embedded"); }, 120_000);
  beforeEach(() => {
    vi.resetModules();
    mocks.getModels.mockReset();
    mocks.getProjectEvermindHead.mockReset();
    mocks.log.mockReset();
    mocks.project = undefined;
    mocks.config = {};
  });

  it("regression: a direct (local/...) pick resolves without any platform read", async () => {
    mocks.getModels.mockRejectedValue(fetchFailed());
    const state = await import("./modelState");
    state.setSelectedModel("local/kimi-code/kimi-for-coding");
    await expect(state.resolveEffectiveModelChoice({} as never)).resolves.toMatchObject({ model: "local/kimi-code/kimi-for-coding", modelStrict: true });
    expect(mocks.getModels).not.toHaveBeenCalled();
  });

  it("regression: an entitlement read failing as unreachable falls back to the configured pick and is reported", async () => {
    mocks.getModels.mockRejectedValue(fetchFailed());
    const state = await import("./modelState");
    state.setSelectedModel("gpt-5");
    await expect(state.resolveEffectiveModelChoice({} as never)).resolves.toMatchObject({ model: "gpt-5", modelStrict: true });
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("model entitlement unreadable (unreachable: fetch failed); using the configured model gpt-5."));
  });

  it("regression: the entitlement read is given the short start-of-run budget, so a hung list cannot hold the turn", async () => {
    mocks.getModels.mockResolvedValue({});
    const state = await import("./modelState");
    state.setSelectedModel("gpt-5");
    await state.resolveEffectiveModelChoice({} as never);
    expect(mocks.getModels).toHaveBeenCalledWith(expect.anything(), false, 3_000);
  });

  it("regression: a project Evermind head that never answers is cut off at its budget and the configured model stands", async () => {
    vi.useFakeTimers();
    try {
      mocks.project = { id: 4 };
      mocks.getProjectEvermindHead.mockReturnValue(new Promise(() => undefined));
      mocks.getModels.mockResolvedValue({});
      const state = await import("./modelState");
      const pending = state.resolveEffectiveModelChoice({} as never);
      await vi.advanceTimersByTimeAsync(3_100);
      await expect(pending).resolves.toEqual({});
      expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("project Evermind head did not answer within 3000 ms"));
    } finally {
      vi.useRealTimers();
    }
  });

  it("regression: stage models resolve (as configured) when every entitlement read fails offline", async () => {
    mocks.getModels.mockRejectedValue(fetchFailed());
    mocks.config = { "models.plan": "plan-model", "models.code": "code-model" };
    const state = await import("./modelState");
    await expect(state.resolveStageModels({} as never)).resolves.toMatchObject({ plan: "plan-model", code: "code-model" });
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("model entitlement unreadable (unreachable: fetch failed); using the configured model plan-model."));
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("using the configured model code-model."));
  });
});
