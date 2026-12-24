import { describe, expect, it } from "vitest";
import { initialModelRunState } from "./index.js";

describe("run-start declining prefixes", () => {
  // regression: the decline-release list was only `evermind/`, so a head pinned as `tenant_model:` or
  // `project_evermind:` that declined a turn failed the run instead of walking the cascade.
  it("covers every own-model ref spelling", () => {
    const state = initialModelRunState({ pick: { model: "tenant_model:support-bot", strict: true }, delegatedRole: null });
    const prefixes = state.policy.options.decliningModelPrefixes;
    for (const model of ["evermind/acme", "project_evermind:42", "tenant_model:support-bot"]) {
      expect(prefixes.some((prefix) => model.startsWith(prefix))).toBe(true);
    }
    expect(prefixes.some((prefix) => "anthropic/claude-sonnet".startsWith(prefix))).toBe(false);
  });
});
