import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Entitlement runs BEFORE the tenant route decision (own-model spec section 4, "Route"): an
 * operator pin the tenant's plan cannot use is dropped first, so it never blocks the stage's
 * promoted tenant model, and the decision (and its route span) sees what actually runs.
 */
const PAID_PIN = "anthropic/claude-premium";
const TENANT = "local/bfi/tenant-a1";

const h = vi.hoisted(() => ({
  decided: [] as Array<{ stage: string; current: string | undefined }>,
}));

vi.mock("vscode", () => ({
  EventEmitter: class {
    event = () => ({ dispose() {} });
    fire() {}
  },
  workspace: { getConfiguration: () => ({ get: () => undefined }) },
}));
vi.mock("../bfApi", () => ({ getProjectEvermindHead: async () => undefined }));
// The catalog answers; the plan does NOT allow the operator's pin.
vi.mock("../gateway/gateway", () => ({
  getModels: async () => ({ models: [] }),
  isModelAllowed: (_choices: unknown, model: string) => model !== PAID_PIN,
}));
vi.mock("../bfApi/platformHealth", () => ({ platformHealth: { state: () => "online" } }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => undefined }));
vi.mock("./localModels", () => ({ isLocalModelRef: (model: string) => model.startsWith("local/") }));
vi.mock("./roleModelPin", () => ({
  NATIVE_RUN_ROLE: "coder",
  roleModelPin: (role: string) => (role === "coder" ? PAID_PIN : undefined),
  reviewModelPin: () => undefined,
  explicitRoleModelPin: () => undefined,
}));
// The real decision's contract: the current model when there is one, else the ready tenant model.
vi.mock("./tenantRoleModels", () => ({
  decideTenantStageModel: (stage: string, current: string | undefined) => {
    h.decided.push({ stage, current });
    return stage === "code" ? (current ?? TENANT) : current;
  },
}));

import { resolveStageModels } from "./modelState";

describe("resolveStageModels — entitlement before the tenant route", () => {
  beforeAll(async () => { await import("@seanhogg/builderforce-brain-embedded"); }, 120_000);

  it("regression: a pin the plan cannot use no longer blocks the promoted tenant model", async () => {
    const stages = await resolveStageModels({} as never);
    expect(stages.code).toBe(TENANT);
    // The decision saw the stage as unnamed (the pin was dropped), so its span names the tenant model.
    expect(h.decided.find((d) => d.stage === "code")).toEqual({ stage: "code", current: undefined });
  });
});
