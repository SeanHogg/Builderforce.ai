import { describe, expect, it } from "vitest";
import {
  normalizeAccountId,
  normalizeAgentId,
  resolveThreadSessionKeys,
} from "./session-key.js";

describe("agent and account id normalization", () => {
  it("shares one rule and differs only in the fallback", () => {
    for (const normalize of [normalizeAgentId, normalizeAccountId]) {
      expect(normalize(" Ops_1 ")).toBe("ops_1");
      expect(normalize("--My Team!--")).toBe("my-team");
      expect(normalize("a".repeat(80))).toHaveLength(64);
    }
    expect(normalizeAgentId("  ")).toBe("main");
    expect(normalizeAgentId("!!!")).toBe("main");
    expect(normalizeAccountId(null)).toBe("default");
    expect(normalizeAccountId("!!!")).toBe("default");
  });
});

describe("resolveThreadSessionKeys", () => {
  it("lowercases the thread id by default", () => {
    expect(resolveThreadSessionKeys({ baseSessionKey: "k", threadId: " AbC " }).sessionKey).toBe(
      "k:thread:abc",
    );
  });

  it("regression: Mattermost keeps the thread id case it always used", () => {
    expect(
      resolveThreadSessionKeys({
        baseSessionKey: "k",
        threadId: " AbC ",
        parentSessionKey: "k",
        preserveThreadIdCase: true,
      }),
    ).toEqual({ sessionKey: "k:thread:AbC", parentSessionKey: "k" });
  });
});
