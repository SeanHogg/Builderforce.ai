import { describe, expect, it, vi } from "vitest";

vi.mock("./transport", () => ({ authed: vi.fn() }));

import { failoverPatchOf } from "./failoverPreferences";

describe("regression: the extension writes only the failover keys that changed", () => {
  it("a switch change carries just the switch", () => {
    expect(failoverPatchOf({ id: "r1", type: "failover.set", autoSelectOnFailover: true })).toEqual({ autoSelectOnFailover: true });
  });
  it("a list change carries just the cleaned list", () => {
    expect(failoverPatchOf({ failoverModels: [" or/a ", "or/a", 4] })).toEqual({ failoverModels: ["or/a"] });
  });
  it("an empty message carries nothing", () => {
    expect(failoverPatchOf({ id: "r2" })).toEqual({});
  });
});
