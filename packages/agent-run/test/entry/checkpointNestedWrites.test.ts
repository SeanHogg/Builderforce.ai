/**
 * regression: a yielded checkpoint shares the live state's nested objects (`checkpointSnapshot` copies only the transcript, the
 * tally and the knowledge lists), so every later write to a nested slice must REPLACE it, never write into it. Two writers did:
 * a working-tree write cleared `state.finish.ciVerified` in place, and the USD budget set `budgetNotices.warned` in place.
 * Here a run with a USD cap and a CI-verified finish crosses several ticks; every saved step-N checkpoint must read the same
 * after step N+1 (and every later step) as when it was saved.
 */
import { expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { openRun, type ModelCompletion, type ModelRequest, type RunPolicy, type RunPorts, type RunState } from "../../src/index.js";
import { localSpendMeter } from "../../src/policy/budget/usd.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

/** Each turn costs $0.21 against a $1 cap: the 80% warning falls on the fifth turn, before the cap is reached. */
const PRICE_MC = 21_000;
const POLICY: RunPolicy = { ...TEST_POLICY, budgets: { usd: 1 } };

const call = (id: string, name: string, args: Record<string, unknown>): ModelCompletion => ({
  content: "", toolCalls: [{ id, name, arguments: JSON.stringify(args) }], usage: { inputTokens: 10, outputTokens: 10, pricedMc: PRICE_MC },
});

function harness(script: ModelCompletion[]): RunPorts {
  let n = 0;
  return {
    model: { complete: async (_request: ModelRequest) => script[n++] ?? { content: "Done.", usage: { inputTokens: 10, outputTokens: 10, pricedMc: PRICE_MC } } },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: () => {} },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    // ONE meter across the invocations, so the spend (and the warning it earns) carries over the ticks.
    spend: localSpendMeter(),
    platform: {
      closed: true,
      verbatimText: true,
      schemas: () => schemas(["read_file", "write_file"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async (name, args) => ({ data: name === "read_file" ? { ok: true, path: String((args as { path?: unknown }).path), content: "x", totalLines: 1, offset: 1, truncated: false } : { ok: true } }),
    },
  };
}

it("regression: a USD cap and a CI-verified finish across ticks never change a saved step-N checkpoint", async () => {
  const ports = harness([
    call("r0", "read_file", { path: "a.ts" }),
    call("r1", "read_file", { path: "b.ts" }),
    call("w1", "write_file", { path: "a.ts", content: "fixed" }),
    call("r2", "read_file", { path: "c.ts" }),
    { content: "Fixed a.ts.", usage: { inputTokens: 10, outputTokens: 10, pricedMc: PRICE_MC } },
  ]);
  const opening = await openRun({ task: TEST_TASK, policy: POLICY, ports, maxSteps: 1 });
  expect(opening.kind).toBe("yielded");
  // The run resumes with its finish CI-verified; the write two steps later must clear it on the LIVE state only.
  const resume = JSON.parse(JSON.stringify(opening.state)) as RunState;
  resume.finish = { ...resume.finish, ciVerified: true };

  const saved: Array<{ state: RunState; json: string }> = [];
  ports.store.save = (state) => { saved.push({ state, json: JSON.stringify(state) }); };
  const outcome = await openRun({ task: TEST_TASK, policy: POLICY, ports, resume });
  expect(outcome.kind).toBe("finished");

  const checkpoints = saved.slice(0, -1);
  expect(checkpoints.length).toBeGreaterThanOrEqual(2);
  for (const { state, json } of checkpoints) expect(JSON.stringify(state)).toBe(json);

  // Both writers did act: the first checkpoint is still CI-verified and un-warned, the run's end is neither.
  const first = JSON.parse(checkpoints[0]!.json) as RunState;
  expect(first.finish.ciVerified).toBe(true);
  expect(first.budgetNotices?.warned).toBeUndefined();
  expect(outcome.state.finish.ciVerified).toBe(false);
  expect(outcome.state.budgetNotices?.warned).toBe(true);
});
