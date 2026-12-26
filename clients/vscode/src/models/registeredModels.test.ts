import { describe, expect, it } from "vitest";
import { registeredModelsOf } from "./registeredModels";
import { TENANT_ARTIFACTS_PATH, createTenantModelRows } from "./tenantModelRows";

const VIEW = { slug: " support ", baseModel: "evermind/project/7/21/v3", trainedModelRef: "models/support", projectId: 21 };

describe("registeredModelsOf", () => {
  it("collects every own-model ref and project a registered model names, and no pool base", () => {
    const { refs, projectIds } = registeredModelsOf([VIEW, { slug: "legal", baseModel: "anthropic/claude", projectId: null }, {}]);
    expect([...refs].sort()).toEqual(["evermind/models/support", "evermind/project/7/21/v3", "tenant_model:legal", "tenant_model:support"]);
    expect([...projectIds]).toEqual([21]);
  });

  it("the workspace's rows answer them, and a reset (another workspace) empties them", async () => {
    const fetchJson = async (path: string) => (path === TENANT_ARTIFACTS_PATH ? { artifacts: [] } : { models: [VIEW] }) as never;
    const rows = createTenantModelRows({ fetchJson, status: async () => "absent", report: () => undefined });
    await rows.refresh();
    expect(rows.registered().refs.has("tenant_model:support")).toBe(true);
    rows.reset();
    expect(rows.registered().refs.size).toBe(0);
  });
});
