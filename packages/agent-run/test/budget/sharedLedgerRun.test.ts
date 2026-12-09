/**
 * The kernel's runs against a SHARED ledger: a hold the run never settled is released on every way out, and the forced final
 * (no-tools) turn of an exhausted run is held to the ledger like any other turn - a refused one is never made.
 */
import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { localSpendMeter, runAgent, type ModelCompletion, type RunEvent, type RunPorts, type SpendMeter } from "../../src/index.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const toolTurn: ModelCompletion = { content: "", toolCalls: [{ id: "c1", name: "noop", arguments: "{}" }] };

function setup(complete: () => Promise<ModelCompletion>, meter: SpendMeter) {
  const events: RunEvent[] = [];
  const ports: RunPorts = {
    model: { complete },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: (e) => void events.push(e) },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    spend: meter,
  };
  const policy = { ...TEST_POLICY, budgets: { ...TEST_POLICY.budgets, usd: 1 } };
  return { ports, policy, events };
}

describe("a run on a shared ledger", () => {
  it("regression: the forced final turn of an exhausted run is not made once the ledger refuses it", async () => {
    let calls = 0;
    let reserves = 0;
    const meter: SpendMeter = {
      ...localSpendMeter(),
      reserve: () => (++reserves === 1 ? { ok: true } : { ok: false, remainingMc: 0, neededMc: 1 }),
      release: () => undefined,
    };
    const run = setup(async () => (calls += 1, toolTurn), meter);
    await runAgent({ task: TEST_TASK, policy: { ...run.policy, budgets: { ...run.policy.budgets, steps: 1 } }, ports: run.ports });
    expect(calls).toBe(1); // the first turn; the forced final turn was refused before any model call
    expect(reserves).toBeGreaterThanOrEqual(2);
  });

  it("regression: the hold is released when the run ends normally", async () => {
    let released = 0;
    const meter: SpendMeter = { ...localSpendMeter(), reserve: () => ({ ok: true }), release: () => void (released += 1) };
    const run = setup(async () => ({ content: "Done." }), meter);
    await runAgent({ task: TEST_TASK, policy: run.policy, ports: run.ports });
    expect(released).toBeGreaterThanOrEqual(1);
  });

  it("regression: the hold is released when the model call throws", async () => {
    let released = 0;
    const meter: SpendMeter = { ...localSpendMeter(), reserve: () => ({ ok: true }), release: () => void (released += 1) };
    const run = setup(async () => { throw new Error("provider down"); }, meter);
    await runAgent({ task: TEST_TASK, policy: run.policy, ports: run.ports });
    expect(released).toBeGreaterThanOrEqual(1);
  });
});
