import { describe, expect, it } from "vitest";
import { declaredLocalModels, listLocalModels, type LocalModel } from "./localModels";

/** The tenant's own models are declared rows: listed by the platform, never probed. */

const TENANT: LocalModel = { ref: "local/bfi/tenant-art1", provider: "bfi", model: "tenant-art1", label: "Support bot", state: "ready" };

describe("declaredLocalModels — tenant rows", () => {
  it("regression: the tenant's models are declared beside Kimi's", () => {
    expect(declaredLocalModels({ enabled: true, endpoints: {}, tenantModels: [TENANT] })).toEqual([TENANT]);
  });

  it("no tenant models and no Kimi: nothing declared (unchanged behaviour)", () => {
    expect(declaredLocalModels({ enabled: true, endpoints: {} })).toEqual([]);
  });

  it("local models disabled: the picker lists no tenant rows", async () => {
    expect(await listLocalModels({ enabled: false, endpoints: {}, tenantModels: [TENANT] })).toEqual([]);
  });

  it("enabled: the picker lists the tenant rows with no runtime to probe", async () => {
    expect(await listLocalModels({ enabled: true, endpoints: {}, tenantModels: [TENANT] }, async () => new Response("", { status: 404 }))).toEqual([TENANT]);
  });
});
