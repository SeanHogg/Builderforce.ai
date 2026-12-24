/**
 * regression: the volatile tail a request carried is kept on the run's state (`RunState.tailTokens`), so a model hand-off on the
 * FIRST turn of a resumed tick (a state read back from its JSON checkpoint) charges the measured tail, not 0.
 */

import { describe, expect, it } from "vitest";
import type { RunMessage, RunPorts, RunState } from "../../src/index.js";
import { handOff } from "../../src/policy/compaction/modelHandOff.js";
import { volatileTail } from "../../src/policy/compaction/pack.js";
import { measureTurnTail, turnTailTokens } from "../../src/turnTail.js";
import { policyCtx } from "../support/policyContext.js";

const WINDOWS: Record<string, number> = { "p/big": 200_000, "p/small": 16_384 };

function ctxFor(messages: RunMessage[], state?: RunState) {
  const ports: Partial<RunPorts> = {
    model: { complete: async () => ({ content: "" }), window: (model) => WINDOWS[model] },
    capabilities: { capabilities: new Set() },
    events: { emit: () => undefined },
  };
  const ctx = policyCtx({ policy: { modelHandoff: true, pinnedModel: "p/small", levers: [] }, messages, ports });
  if (state) ctx.state = state;
  ctx.state.preparedFor = "p/big";
  return ctx;
}

// About 11K tokens of rows against a 16K window less its 4K reserve: fits alone, and no longer fits beside a 3K tail.
const rows = (): RunMessage[] => [
  { role: "system", content: "sys" },
  { role: "user", content: "TASK", task: true },
  ...Array.from({ length: 10 }, (_, i): RunMessage => ({ role: i % 2 === 0 ? "assistant" : "user", content: `row ${i} ${"x".repeat(4_000)}` })),
  { role: "user", content: "LATEST" },
];

describe("regression: a resumed tick's first hand-off charges the tail the last request carried", () => {
  it("the measured tail survives the JSON checkpoint and cuts a context that only fits without it", async () => {
    const tick1 = ctxFor(rows());
    measureTurnTail(tick1.state, [...rows(), volatileTail([`## brief\n${"b".repeat(12_000)}`]) as unknown as RunMessage]);
    const measured = turnTailTokens(tick1.state);
    expect(measured).toBeGreaterThan(0);

    const resumed = ctxFor(rows(), JSON.parse(JSON.stringify(tick1.state)) as RunState);
    expect(turnTailTokens(resumed.state)).toBe(measured);
    expect((await handOff(resumed))!.dropped).toBeGreaterThan(0);

    // The same rows with no tail measured fit whole: the cut above is the tail's.
    const bare = ctxFor(rows());
    expect((await handOff(bare))!.dropped).toBe(0);
  });

  it("a request with no tail clears the figure rather than leaving a stale one", () => {
    const ctx = ctxFor(rows());
    measureTurnTail(ctx.state, [volatileTail(["## brief\nsome"]) as unknown as RunMessage]);
    expect(turnTailTokens(ctx.state)).toBeGreaterThan(0);
    measureTurnTail(ctx.state, [{ role: "user", content: "plain" }]);
    expect(turnTailTokens(ctx.state)).toBe(0);
    expect(JSON.parse(JSON.stringify(ctx.state))).not.toHaveProperty("tailTokens");
  });
});
