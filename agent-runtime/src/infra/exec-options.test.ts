import { describe, expect, it } from "vitest";
import { normalizeExecAsk, normalizeExecHost, normalizeExecSecurity } from "./exec-options.js";

describe("exec options", () => {
  it("accepts every allowed value, trimmed and case-insensitive", () => {
    expect(["sandbox", " Gateway ", "NODE"].map((v) => normalizeExecHost(v))).toEqual([
      "sandbox",
      "gateway",
      "node",
    ]);
    expect(["deny", " AllowList ", "FULL"].map((v) => normalizeExecSecurity(v))).toEqual([
      "deny",
      "allowlist",
      "full",
    ]);
    expect(["off", " On-Miss ", "ALWAYS"].map((v) => normalizeExecAsk(v))).toEqual([
      "off",
      "on-miss",
      "always",
    ]);
  });

  it("anything else is undefined, never a permissive value", () => {
    for (const normalize of [normalizeExecHost, normalizeExecSecurity, normalizeExecAsk]) {
      for (const raw of [undefined, null, "", "  ", "ful", "full access", "on miss"]) {
        expect(normalize(raw)).toBeUndefined();
      }
    }
  });
});
