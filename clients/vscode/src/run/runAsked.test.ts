import { describe, expect, it } from "vitest";
import { resolveContinuation } from "@builderforce/agent-stall";
import { anchoredAsk, askedText } from "./runAsked";

const LONG_ASK = "We want add A NEW tab for Agents with an Auto Flow default that coordinates the other agents.";

describe("anchoredAsk", () => {
  it("regression: a bare continuation reads the person's earlier ask, not the bare word", () => {
    const out = anchoredAsk({
      userTurn: "implement",
      seed: [
        { role: "user", content: LONG_ASK },
        { role: "assistant", content: "Here is the plan." },
      ],
    });
    expect(out).toContain(LONG_ASK);
    expect(out).toContain('"implement"');
    expect(askedText("implement")).toBe("implement");
  });

  it("regression: injected seed rows are never the anchor", () => {
    const out = anchoredAsk({
      userTurn: "go",
      seed: [
        { role: "user", content: LONG_ASK },
        { role: "assistant", content: "ok" },
        { role: "user", content: "Resume: the sub-agent brief verbatim" },
        { role: "assistant", content: "done" },
      ],
      seedIds: [1, 2, 3, 4],
      injectedTurnIds: [3],
    });
    expect(out).toContain(LONG_ASK);
    expect(out).not.toContain("sub-agent brief");
  });

  it("a normal ask is returned unchanged", () => {
    expect(anchoredAsk({ userTurn: "fix the login redirect", seed: [{ role: "user", content: LONG_ASK }] })).toBe("fix the login redirect");
  });

  it("no seed, or no earlier real ask, leaves the bare word", () => {
    expect(anchoredAsk({ userTurn: "implement" })).toBe("implement");
    expect(anchoredAsk({ userTurn: "implement", seed: [{ role: "user", content: "go" }] })).toBe("implement");
  });

  it("no userTurn is undefined", () => {
    expect(anchoredAsk({})).toBeUndefined();
  });

  it("regression: the VSIX context pack and the run goal anchor the same turn identically", () => {
    const cases: Array<{ turn: string; reply: string }> = [
      { turn: "implement", reply: "Here is the plan." },
      { turn: "yes", reply: "Want me to show the summary?" },
      { turn: "yes", reply: "Nothing has been changed yet — say the word and I will apply it." },
      { turn: "go ahead", reply: "Done reading." },
    ];
    for (const { turn, reply } of cases) {
      const seed = [
        { role: "user" as const, content: LONG_ASK },
        { role: "assistant" as const, content: reply },
      ];
      const shared = resolveContinuation({ latest: turn, priorAsks: [LONG_ASK], previousAssistantText: reply });
      expect(anchoredAsk({ userTurn: turn, seed })).toBe(shared.request);
    }
  });

  it("regression: \"yes\" to an offer to show something does not re-target the run to an earlier ask", () => {
    const out = anchoredAsk({
      userTurn: "yes",
      seed: [
        { role: "user", content: LONG_ASK },
        { role: "assistant", content: "Want me to show the summary?" },
      ],
    });
    expect(out).toBe("yes");
  });
});
