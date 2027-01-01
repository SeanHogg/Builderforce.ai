import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ healthState: "online", getModels: vi.fn(async () => undefined) }));

vi.mock("vscode", () => ({
  EventEmitter: class {
    event = () => ({ dispose() {} });
    fire() {}
  },
  workspace: { getConfiguration: () => ({ get: () => undefined }) },
}));
vi.mock("../bfApi", () => ({ getProjectEvermindHead: async () => undefined }));
vi.mock("../gateway/gateway", () => ({ getModels: mocks.getModels, isModelAllowed: () => true }));
vi.mock("../bfApi/platformHealth", () => ({ platformHealth: { state: () => mocks.healthState } }));
vi.mock("./localModels", () => ({ isLocalModelRef: (model: string) => model.startsWith("local/") }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => undefined }));
vi.mock("./roleModelPin", () => ({ NATIVE_RUN_ROLE: "coder", roleModelPin: () => undefined }));

const memento = () => {
  const data = new Map<string, unknown>();
  return {
    get: <T>(key: string) => data.get(key) as T | undefined,
    update: async (key: string, value: unknown) => void data.set(key, value),
    keys: () => [...data.keys()],
  };
};

// The mode (`builderforce.inferenceMode`) is a setting and survives a reload; a pick kept
// only in memory did not, so Specific came back with nothing picked and every turn failed
// `no_specific_model` while the `/` menu still showed Kimi K3.
describe("the model pick survives a reload", () => {
  // `modelState` pulls in the whole brain-embedded bundle (real, not mocked): cold, under a
  // combined run's load, that first import outlasts a test's 5 s and strands its async
  // body, which then binds a store on a module the NEXT test shares. Warm it once, outside any test.
  beforeAll(async () => { await import("@seanhogg/builderforce-brain-embedded"); }, 120_000);
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    mocks.healthState = "online";
    mocks.getModels.mockClear();
  });

  it("inherits the web pool only for the current identity until an explicit editor pick", async () => {
    const state = await import("./modelState");
    const session = await import("../bfApi/sessionIdentity");
    let identity = "1:alice";
    session.setSessionIdentityProvider(() => identity);
    state.adoptCloudPool(identity, true);
    expect(state.pickedChoice()).toEqual({ routingMode: "byo_pool" });
    identity = "2:alice";
    expect(state.pickedChoice()).toEqual({});
    identity = "1:alice";
    state.setSelectedModel(undefined);
    expect(state.pickedChoice()).toEqual({});
  });

  it("restores the saved pick at activation", async () => {
    const store = memento();
    const before = await import("./modelState");
    before.bindModelPickStore(store as never);
    before.setSelectedModel("direct/kimi-code/k3");

    vi.resetModules();
    const after = await import("./modelState");
    after.bindModelPickStore(store as never);
    expect(await after.resolveEffectiveModelChoice({} as never)).toMatchObject({ model: "direct/kimi-code/k3", modelStrict: true });
  });

  it("restores Auto and the BYO pool as explicit choices too", async () => {
    const store = memento();
    const before = await import("./modelState");
    before.bindModelPickStore(store as never);
    before.setSelectedModelPool();

    vi.resetModules();
    const after = await import("./modelState");
    after.bindModelPickStore(store as never);
    expect(await after.resolveEffectiveModelChoice({} as never)).toEqual({ routingMode: "byo_pool" });
  });

  it("regression: signing out clears gateway choices and keeps local provider choices", async () => {
    const store = memento();
    const state = await import("./modelState");
    state.bindModelPickStore(store as never);
    state.setSelectedModelPool();
    await state.clearGatewayPick();
    expect(store.get("builderforce.modelPick")).toBeUndefined();
    expect(state.pickedChoice()).toEqual({});
    state.setSelectedModel("local/kimi-code/k3");
    await state.clearGatewayPick();
    expect(store.get("builderforce.modelPick")).toMatchObject({ model: "local/kimi-code/k3" });
  });

  it("ignores a malformed saved value", async () => {
    const store = memento();
    await store.update("builderforce.modelPick", { mode: "model" });
    const state = await import("./modelState");
    state.bindModelPickStore(store as never);
    expect(await state.resolveEffectiveModelChoice({} as never)).toEqual({});
  });

  it("keeps a gateway pin without reading the catalog while the platform is unreachable", async () => {
    mocks.healthState = "unreachable";
    const state = await import("./modelState");
    state.bindModelPickStore(memento() as never);
    state.setSelectedModel("direct/kimi-code/k3");
    expect(await state.resolveEffectiveModelChoice({} as never)).toMatchObject({ model: "direct/kimi-code/k3" });
    expect(mocks.getModels).not.toHaveBeenCalled();
  });
});
