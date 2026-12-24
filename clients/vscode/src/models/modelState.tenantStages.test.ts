import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The run's stage models with the tenant's OWN models (own-model spec section 4, "Route"): a stage
 * nothing named runs on the tenant model the decision returns — which only ever returns a model
 * already downloaded. Run setup never downloads: nothing here fetches.
 */
const h = vi.hoisted(() => ({
  decide: vi.fn((_stage: string, current: string | undefined): string | undefined => current),
  ensureModel: vi.fn(async (_ref: string) => "downloaded"),
  order: [] as string[],
}));

vi.mock("vscode", () => ({
  EventEmitter: class {
    event = () => ({ dispose() {} });
    fire() {}
  },
  workspace: { getConfiguration: () => ({ get: () => undefined }) },
}));
vi.mock("../bfApi", () => ({ getProjectEvermindHead: async () => undefined }));
vi.mock("../gateway/gateway", () => ({ getModels: async () => undefined, isModelAllowed: () => true }));
vi.mock("../bfApi/platformHealth", () => ({ platformHealth: { state: () => "online" } }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => undefined }));
vi.mock("./localModels", () => ({ isLocalModelRef: (model: string) => model.startsWith("local/") }));
vi.mock("./roleModelPin", () => ({
  NATIVE_RUN_ROLE: "coder",
  roleModelPin: () => undefined,
  reviewModelPin: () => undefined,
  explicitRoleModelPin: () => undefined,
}));
vi.mock("./tenantRoleModels", () => ({
  decideTenantStageModel: (stage: string, current: string | undefined) => {
    h.order.push(`decide:${stage}`);
    return h.decide(stage, current);
  },
  ensureTenantModelReady: (ref: string) => h.ensureModel(ref),
}));

import { resolveStageModels } from "./modelState";

const TENANT = "local/bfi/tenant-a1";

describe("resolveStageModels — the tenant's own model per stage", () => {
  // `modelState` pulls in the real brain-embedded bundle: warm it once, outside any test.
  beforeAll(async () => { await import("@seanhogg/builderforce-brain-embedded"); }, 120_000);
  beforeEach(() => {
    h.order.length = 0;
    h.ensureModel.mockClear();
    h.decide.mockImplementation((stage, current) => (stage === "code" ? TENANT : current));
  });

  it("regression: an unnamed stage the decision routed to a (ready) tenant model runs on it, with NO download during setup", async () => {
    const stages = await resolveStageModels({} as never);
    expect(stages.code).toBe(TENANT);
    expect(h.ensureModel).not.toHaveBeenCalled();
    // Only the stages whose name IS a model role are routed (plan, code, review).
    expect(h.order.filter((o) => o.startsWith("decide:"))).toEqual(["decide:plan", "decide:code", "decide:review"]);
  });

  it("a stage the decision leaves unchanged stays as it was, and nothing is fetched", async () => {
    h.decide.mockImplementation((_stage, current) => current);
    const stages = await resolveStageModels({} as never);
    expect(stages.code).toBeUndefined();
    expect(h.ensureModel).not.toHaveBeenCalled();
  });
});
