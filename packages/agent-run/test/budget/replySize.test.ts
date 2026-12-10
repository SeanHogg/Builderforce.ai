/** The ONE rule for the reply a spend hold assumes, used by the kernel's turn hold and by a host's admission before a run exists. */
import { describe, expect, it } from "vitest";
import { firstTurnReplyTokens, replyTokensFor, type RunPolicy } from "../../src/index.js";
import { TEST_POLICY } from "../support/policyContext.js";

const known = (ceiling: number) => ({ maxOutput: () => ceiling });
const none = {};

describe("replyTokensFor", () => {
  it("the model policy's own cap wins over everything", () => {
    expect(replyTokensFor({ model: "m", maxTokens: 100 }, known(64_000), { replyTokens: 3_000, reserveTokens: 2_000 })).toBe(100);
  });

  it("then the serving model's known ceiling, over the declared default and the reserve", () => {
    expect(replyTokensFor({ model: "m" }, known(64_000), { replyTokens: 3_000, reserveTokens: 2_000 })).toBe(64_000);
  });

  it("then the declared default, then the reserve, else nothing (the ledger's own expected reply)", () => {
    expect(replyTokensFor({ model: "m" }, none, { replyTokens: 3_000, reserveTokens: 2_000 })).toBe(3_000);
    expect(replyTokensFor({ model: "m" }, none, { reserveTokens: 2_000 })).toBe(2_000);
    expect(replyTokensFor(undefined, none, {})).toBeUndefined();
  });

  it("names the model by the pin when no policy spoke, and by the decision when one did", () => {
    const ceilings = { maxOutput: (model: string) => (model === "pinned" ? 5_000 : 9_000) };
    expect(replyTokensFor(undefined, ceilings, {}, "pinned")).toBe(5_000);
    expect(replyTokensFor({ model: "other" }, ceilings, {}, "pinned")).toBe(9_000);
    // A decision that names no model (a released pin) is not served by the pin's ceiling.
    expect(replyTokensFor({}, ceilings, {}, "pinned")).toBeUndefined();
  });
});

describe("firstTurnReplyTokens", () => {
  const policy: RunPolicy = { ...TEST_POLICY, role: "code", budgets: { replyTokens: 777 } };

  it("is the model policy's own decision for a fresh run (its role cap), through the same rule", () => {
    // A fresh run starts in the `plan` phase: a tool turn is asked as `plan` and a conversation turn as `chat`, each capped at 4096
    // by the role table (`ROLE_OUTPUT_CAPS`), over the declared 777 and a known ceiling.
    expect(firstTurnReplyTokens(policy, none, true)).toBe(4_096);
    expect(firstTurnReplyTokens(policy, none, false)).toBe(4_096);
    expect(firstTurnReplyTokens(policy, known(64_000), true)).toBe(4_096);
  });

  it("falls to the declared default when the policy names no cap and the model is unknown", () => {
    const uncapped: RunPolicy = { ...policy, modelHandoff: {} as RunPolicy["modelHandoff"] };
    expect(firstTurnReplyTokens(uncapped, none, true)).toBe(777);
  });
});
