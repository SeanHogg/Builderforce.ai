/**
 * The step's tool selection (`kernelSelection.ts`) asks the tools policy up to three times — the forced-turn ladder, the
 * surface's menu, the fallback — and the tools policy now re-runs it only when its inputs changed between the asks
 * (`selectionInputs.ts` `turnSelection`). Held IDENTICAL to the old path: the ORIGINAL selection
 * (`support/legacySelectedTools.ts`, frozen from origin/main) asked afresh every time must advertise the same tools.
 */
import { describe, expect, it, vi } from "vitest";
import type { ToolSchema } from "@builderforce/agent-tools";
import type { TurnContext } from "@builderforce/agent-loop";
import type { RunMessage } from "../src/contract.js";
import type { KernelRun } from "../src/kernelHooks.js";
import { selectTurn } from "../src/kernelSelection.js";
import type { PolicyContext, PolicyHooks, ToolsHook } from "../src/policy/hooks.js";
import { CacheServedStreak } from "../src/policy/tools/cacheServedStreak.js";
import { toolsHook } from "../src/policy/tools/index.js";
import { freshState } from "../src/runState.js";
import type { TurnEnv, TurnMenu } from "../src/surface.js";
import { TEST_POLICY } from "./support/policyContext.js";
import { legacySelectedTools } from "./support/legacySelectedTools.js";

const counted = vi.hoisted(() => ({ selections: 0 }));
vi.mock("../src/policy/tools/selectTools.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/policy/tools/selectTools.js")>();
  return {
    ...actual,
    selectToolsForTurn: (...args: Parameters<typeof actual.selectToolsForTurn>) => {
      counted.selections += 1;
      return actual.selectToolsForTurn(...args);
    },
  };
});

const tool = (name: string): ToolSchema => ({ type: "function", function: { name, description: name.replace(/_/g, " "), parameters: { type: "object", properties: {} } } });
const OFFERED = ["list_files", "search_code", "read_file", "write_file", "edit_file", "run_checks", "finish", "builtin_tasks_create", "builtin_incidents_open", "hand_off"].map(tool);

type ForcedTurn = NonNullable<PolicyHooks["guards"]["forcedTurn"]>;
interface Scenario {
  name: string;
  /** The guards' forced-turn ladder (absent ⇒ none bound). */
  forcedTurn?: ForcedTurn;
  /** The surface's turn (absent ⇒ none). */
  turn?: (env: TurnEnv) => Promise<TurnMenu | void>;
  /** Selector runs per step: before (every ask re-selects) and after (re-selected only when the inputs changed). */
  runs: { before: number; after: number };
}

const asksAndLeaves: ForcedTurn = async (_ctx, env) => { await env.select(); };
const SCENARIOS: Scenario[] = [
  { name: "no ladder, no surface turn", runs: { before: 1, after: 1 } },
  { name: "surface turn selects and leaves the selection standing", turn: async (env) => { await env.select(); }, runs: { before: 2, after: 1 } },
  { name: "surface turn selects and adds only a tail", turn: async (env) => { await env.select(); return { tail: ["note"] }; }, runs: { before: 2, after: 1 } },
  { name: "surface turn answers its own menu", turn: async (env) => ({ tools: (await env.select()).slice(0, 2) }), runs: { before: 1, after: 1 } },
  { name: "a ladder that asks, then decides nothing", forcedTurn: asksAndLeaves, turn: async (env) => { await env.select(); }, runs: { before: 3, after: 1 } },
  {
    name: "forced-turn ladder: the in-tree shape (selection carried as `selected`)",
    forcedTurn: async (_ctx, env) => ({ selected: await env.select() }),
    turn: async (env) => { await env.select(); },
    runs: { before: 1, after: 1 },
  },
  {
    name: "forced-turn ladder: the hand-off moves the role AFTER it selected",
    forcedTurn: async (ctx, env) => { await env.select(); (ctx.policy as { role: string }).role = "plan"; },
    turn: async (env) => { await env.select(); },
    runs: { before: 3, after: 2 },
  },
  {
    name: "forced-turn ladder: a tool is loaded after the ladder selected",
    turn: async (env) => { await env.select(); },
    forcedTurn: async (ctx, env) => { await env.select(); ctx.state.loadedTools = ["builtin_incidents_open"]; },
    runs: { before: 3, after: 2 },
  },
];

function runOf(scenario: Scenario, tools: ToolsHook): KernelRun {
  const policy = { ...TEST_POLICY, role: "code" };
  const input = {
    task: { prompt: "Use builtin_tasks_create to file it", dispatch: { source: "chat" } },
    policy,
    ports: { events: { emit: () => undefined }, ...(scenario.turn ? { platform: { schemas: () => OFFERED, turn: scenario.turn } } : {}) },
  };
  const hooks = { tools, guards: { ...(scenario.forcedTurn ? { forcedTurn: scenario.forcedTurn } : {}), finalTurn: () => false } } as unknown as PolicyHooks;
  const transcript: RunMessage[] = [{ role: "user", content: "go" }, { role: "assistant", content: "", toolCalls: [{ id: "a", name: "read_file", arguments: "{}" }] }];
  return { input, state: freshState(policy as never), hooks, transcript, offered: OFFERED, cache: new CacheServedStreak(), facts: {} } as unknown as KernelRun;
}

const ctx = { step: 1, stepInCall: 1 } as unknown as TurnContext<RunMessage>;
const names = (tools: readonly ToolSchema[] | void) => (tools ? tools.map((t) => t.function.name) : []);
/** The old path: the original selection, asked afresh on every ask. */
const foreign: ToolsHook = { ...toolsHook, select: (c: PolicyContext, o: readonly ToolSchema[]) => legacySelectedTools(c, o) };

describe("kernelSelection: the step's selection is asked once while its inputs are unchanged", () => {
  for (const scenario of SCENARIOS) {
    it(`regression: ${scenario.name} — advertises what the per-ask path advertised`, async () => {
      counted.selections = 0;
      const before = await selectTurn(runOf(scenario, foreign), ctx);
      expect(counted.selections).toBe(scenario.runs.before);
      counted.selections = 0;
      const after = await selectTurn(runOf(scenario, toolsHook), ctx);
      expect(counted.selections).toBe(scenario.runs.after);
      expect(names(after.tools)).toEqual(names(before.tools));
      expect(Boolean(after.forced)).toBe(Boolean(before.forced));
      expect(names(after.forced?.selected as ToolSchema[] | undefined)).toEqual(names(before.forced?.selected as ToolSchema[] | undefined));
      expect(after.tail).toEqual(before.tail);
    });
  }

  it("each ask gets its own array: a caller editing its copy never edits the next ask's", async () => {
    let first: ToolSchema[] | undefined;
    const scenario: Scenario = {
      name: "mutating surface",
      turn: async (env) => { first = (await env.select()) as ToolSchema[]; first.length = 0; },
      runs: { before: 2, after: 1 },
    };
    const selection = await selectTurn(runOf(scenario, toolsHook), ctx);
    expect(first).toEqual([]);
    expect(names(selection.tools)).toContain("read_file");
  });
});
