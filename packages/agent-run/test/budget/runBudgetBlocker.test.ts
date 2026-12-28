/**
 * AE-11 - the kernel's USD cap (`RunPolicy.budgets.usd`, the hook the IDE Brain's run is held to) decides through the shared
 * run budget verdict (`evaluateRunBudget`, `@builderforce/agent-tools/run-guards`): a run at its cap stops with a typed `budget_exhausted`
 * blocker on the `budget.contained` event, and a run inside it is not stopped.
 */
import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { evaluateRunBudget } from "@builderforce/agent-tools/run-guards";
import { localSpendMeter, runAgent, usdBudget, type ModelCompletion, type RunEvent, type RunPorts } from "../../src/index.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const ONE_USD_MC = 100_000;

function ports(answers: ModelCompletion[]) {
  const events: RunEvent[] = [];
  let n = 0;
  const p: RunPorts = {
    model: {
      complete: async () => {
        const answer = answers[n++];
        if (!answer) throw new Error("script exhausted");
        return answer;
      },
    },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: (e) => void events.push(e) },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
  };
  return { ports: p, events };
}

const pricedTurn = (pricedMc: number): ModelCompletion => ({ content: "", toolCalls: [{ id: "c1", name: "noop", arguments: "{}" }], usage: { pricedMc } } as ModelCompletion);

describe("the kernel USD cap (AE-11)", () => {
  it("contains a run at its cap with the shared verdict's budget_exhausted blocker", () => {
    const meter = localSpendMeter();
    const budget = usdBudget(1, meter)!;
    meter.add(ONE_USD_MC);
    const verdict = budget.beforeTurn();
    const shared = evaluateRunBudget({ spendMillicents: ONE_USD_MC }, { maxSpendMillicents: ONE_USD_MC });
    expect(shared.ok).toBe(false);
    expect(verdict).toMatchObject({ kind: "contain", blocker: { kind: "budget_exhausted" } });
    expect(verdict && verdict.kind === "contain" ? verdict.blocker : undefined).toEqual(shared.ok ? undefined : shared.blocker);
  });

  it("does not contain a run inside its cap", () => {
    const meter = localSpendMeter();
    const budget = usdBudget(1, meter)!;
    meter.add(ONE_USD_MC / 2);
    expect(budget.beforeTurn()).toBeUndefined();
  });

  it("emits the blocker on budget.contained when a priced turn spends the cap mid-run", async () => {
    const run = ports([pricedTurn(ONE_USD_MC), { content: "never asked" }]);
    const outcome = await runAgent({ task: TEST_TASK, policy: { ...TEST_POLICY, budgets: { ...TEST_POLICY.budgets, usd: 1 } }, ports: run.ports });
    const contained = run.events.find((e): e is Extract<RunEvent, { kind: "budget.contained" }> => e.kind === "budget.contained");
    expect(contained?.blocker).toMatchObject({ kind: "budget_exhausted", evidence: `spend used ${ONE_USD_MC} of ${ONE_USD_MC} millicents` });
    expect(outcome.kind).toBe("finished");
  });
});

it("regression: budget notices survive JSON checkpoints and remain independent for another run", () => {
  const meter = localSpendMeter();
  const cap = 10;
  meter.add(0.85 * cap * ONE_USD_MC);
  const notices = {};
  const first = usdBudget(cap, meter, notices)!;
  expect(first.beforeTurn()?.kind).toBe("warn");
  expect(first.afterTurn(undefined)).toBe(true);
  const resumed = usdBudget(cap, meter, JSON.parse(JSON.stringify(notices)))!;
  expect(resumed.beforeTurn()).toBeUndefined();
  expect(resumed.afterTurn(undefined)).toBe(false);
  expect(meter.unpricedCalls()).toBe(2);
  const sibling = usdBudget(cap, meter)!;
  expect(sibling.beforeTurn()?.kind).toBe("warn");
  expect(sibling.afterTurn(undefined)).toBe(true);
});
