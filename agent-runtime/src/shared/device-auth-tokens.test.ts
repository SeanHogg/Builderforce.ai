import { describe, expect, it, vi } from "vitest";
import type { DeviceAuthStore } from "./device-auth.js";
import { createDeviceAuthTokens } from "./device-auth-tokens.js";

function setup(initial: DeviceAuthStore | null = null) {
  let store = initial;
  const write = vi.fn((next: DeviceAuthStore) => {
    store = next;
  });
  return { tokens: createDeviceAuthTokens({ read: () => store, write }), write, current: () => store };
}

describe("createDeviceAuthTokens", () => {
  it("saves under the trimmed role with normalized scopes and loads it back", () => {
    const { tokens } = setup();
    const entry = tokens.save({
      deviceId: "d1",
      role: " operator ",
      token: "t1",
      scopes: ["b", " a ", "", "b"],
    });
    expect(entry).toMatchObject({ token: "t1", role: "operator", scopes: ["a", "b"] });
    expect(tokens.load({ deviceId: "d1", role: "operator" })).toEqual(entry);
  });

  it("keeps the other roles of the same device", () => {
    const { tokens } = setup();
    tokens.save({ deviceId: "d1", role: "operator", token: "t1" });
    tokens.save({ deviceId: "d1", role: "node", token: "t2" });
    expect(tokens.load({ deviceId: "d1", role: "operator" })?.token).toBe("t1");
  });

  it("never reads, clears or carries over the tokens of another device", () => {
    const { tokens, write, current } = setup();
    tokens.save({ deviceId: "d1", role: "operator", token: "t1" });
    expect(tokens.load({ deviceId: "d2", role: "operator" })).toBeNull();
    write.mockClear();
    tokens.clear({ deviceId: "d2", role: "operator" });
    expect(write).not.toHaveBeenCalled();
    tokens.save({ deviceId: "d2", role: "node", token: "t2" });
    expect(Object.keys(current()?.tokens ?? {})).toEqual(["node"]);
  });

  it("clears one role and skips the write when there is nothing to clear", () => {
    const { tokens, write } = setup();
    tokens.save({ deviceId: "d1", role: "operator", token: "t1" });
    tokens.save({ deviceId: "d1", role: "node", token: "t2" });
    tokens.clear({ deviceId: "d1", role: "operator" });
    expect(tokens.load({ deviceId: "d1", role: "operator" })).toBeNull();
    expect(tokens.load({ deviceId: "d1", role: "node" })?.token).toBe("t2");
    write.mockClear();
    tokens.clear({ deviceId: "d1", role: "operator" });
    expect(write).not.toHaveBeenCalled();
  });

  it("rejects an entry whose token is not a string", () => {
    const { tokens } = setup({
      version: 1,
      deviceId: "d1",
      tokens: { operator: { role: "operator" } as never },
    });
    expect(tokens.load({ deviceId: "d1", role: "operator" })).toBeNull();
  });
});
