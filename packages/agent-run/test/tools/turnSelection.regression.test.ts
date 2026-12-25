/**
 * The tools hook's selection is made once per turn while its inputs are unchanged (`selectionInputs.ts` `turnSelection`): the
 * kernel's asks, each dispatched call's preflight (a deferred tool called anyway is loaded) and `tool_search` read it instead of
 * re-running it. The oracle is the ORIGINAL selection (`support/legacySelectedTools.ts`, frozen from origin/main) asked afresh on
 * every call, as the old path did; every answer below is held identical to it.
 */
import { describe, expect, it, vi } from "vitest";
import type { ToolSchema } from "@builderforce/agent-tools";
import type { PolicyContext, PolicyToolCall } from "../../src/policy/hooks.js";
import { runToolSearch } from "../../src/policy/tools/searchHelpers.js";
import { toolsHook } from "../../src/policy/tools/index.js";
import { pinnedNames } from "../../src/policy/tools/selectionInputs.js";
import { legacyPinnedNames, legacySelectedTools } from "../support/legacySelectedTools.js";
import { policyCtx } from "../support/policyContext.js";

// Counts the selector runs: one per full selection on the catalog path (the ranker lives behind it).
const counted = vi.hoisted(() => ({ selections: 0 }));
vi.mock("../../src/policy/tools/selectTools.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/policy/tools/selectTools.js")>();
  return {
    ...actual,
    selectToolsForTurn: (...args: Parameters<typeof actual.selectToolsForTurn>) => {
      counted.selections += 1;
      return actual.selectToolsForTurn(...args);
    },
  };
});

const tool = (name: string, description = name.replace(/_/g, " ")): ToolSchema => ({
  type: "function", function: { name, description, parameters: { type: "object", properties: {} } },
});
const CORE = ["list_files", "search_code", "read_file", "write_file", "edit_file", "delete_file", "run_checks", "ask_human", "finish", "web_fetch"];
const PLATFORM = ["builtin_tasks_create", "builtin_tasks_list", "builtin_key_results_update", "builtin_incidents_open", "builtin_kanban_signoff"];
const CATALOG = [...CORE, ...PLATFORM].map((n) => tool(n));
/** 90 extra tools, enough that pinning them all makes the ONE catalog oversized (the ranker trims it). */
const MANY = Array.from({ length: 90 }, (_, i) => tool(`bulk_tool_${String(i).padStart(3, "0")}`, `bulk operation number ${i}`));
const PROMPT = "Use `builtin_tasks_create` to file follow-ups.\nDo the task.";

const assistant = (...names: string[]) => ({ role: "assistant" as const, content: "", toolCalls: names.map((name, i) => ({ id: `c${i}`, name, arguments: "{}" })) });

interface Fixture {
  name: string;
  ctx: () => PolicyContext;
  calls: string[];
}

function ctxOf(over: { tools?: ToolSchema[]; levers?: string[]; loaded?: string[]; messages?: ReturnType<typeof assistant>[]; policy?: Record<string, unknown>; ports?: Record<string, unknown> } = {}): PolicyContext {
  const ctx = policyCtx({
    policy: { role: "code", levers: (over.levers ?? []) as never, ...(over.policy ?? {}) } as never,
    task: { prompt: PROMPT, dispatch: { source: "chat" } },
    messages: over.messages ?? [],
    ports: (over.ports ?? {}) as never,
  });
  if (over.loaded) ctx.state.loadedTools = [...over.loaded];
  return { ...ctx, tools: over.tools ?? CATALOG };
}

const FIXTURES: Fixture[] = [
  // The call's own assistant row pins it: a deferred tool the model names in this turn is advertised, so nothing is loaded.
  { name: "deferred tool named in the same turn", ctx: () => ctxOf({ messages: [assistant("builtin_key_results_update")] }), calls: ["builtin_key_results_update"] },
  // No row names it (the transcript was compacted, or the call reached here by another name): it is not advertised, so it is loaded.
  { name: "deferred tool not selected", ctx: () => ctxOf(), calls: ["builtin_key_results_update", "builtin_incidents_open"] },
  { name: "core tool already advertised", ctx: () => ctxOf({ messages: [assistant("read_file")] }), calls: ["read_file"] },
  { name: "a tool already loaded", ctx: () => ctxOf({ loaded: ["builtin_incidents_open"] }), calls: ["builtin_incidents_open"] },
  { name: "tool the surface does not offer", ctx: () => ctxOf(), calls: ["not_a_tool"] },
  { name: "c3 lever on", ctx: () => ctxOf({ levers: ["c3_task_state"] }), calls: ["builtin_tasks_list", "update_task_state", "tool_search"] },
  { name: "sign-off owed", ctx: () => ctxOf({ policy: { signoff: true } }), calls: ["builtin_kanban_signoff"] },
  { name: "a gate withholds the called tool", ctx: () => ctxOf({ policy: { approvalGates: [{ id: "g1", tool: "builtin_tasks_list", effect: "block" }] }, messages: [assistant("builtin_tasks_list")] }), calls: ["builtin_tasks_list"] },
  { name: "a gate withholds tool_search itself", ctx: () => ctxOf({ tools: [...CATALOG, tool("tool_search")], policy: { approvalGates: [{ id: "g2", tool: "tool_search", effect: "block" }] } }), calls: ["builtin_tasks_list"] },
  { name: "repo.symbols capability", ctx: () => ctxOf({ tools: [...CATALOG, tool("find_symbol")], ports: { capabilities: { capabilities: new Set(["repo.symbols"]) } } }), calls: ["find_symbol"] },
  { name: "duplicate offered names", ctx: () => ctxOf({ tools: [...CATALOG, tool("builtin_tasks_list"), tool("read_file")] }), calls: ["builtin_tasks_list"] },
  // Oversized: every bulk tool is pinned, so the catalog passes the selector's limit and the ranker trims it.
  { name: "oversized catalog (ranker trims)", ctx: () => ctxOf({ tools: [...CATALOG, ...MANY], messages: [assistant(...MANY.map((t) => t.function.name))] }), calls: ["bulk_tool_089", "bulk_tool_000", "builtin_incidents_open"] },
  { name: "chat-reply scope", ctx: () => ctxOf({ policy: { toolScope: "chat-reply" } }), calls: ["builtin_tasks_list", "read_file"] },
  { name: "closed surface catalog", ctx: () => ctxOf({ ports: { platform: { closed: true, schemas: () => CATALOG, selection: { query: "tasks", limit: 4, required: new Set<string>() } }, events: { emit: () => undefined } } }), calls: ["builtin_tasks_list", "read_file"] },
];

/** The old `loadCalledDeferredTool`, verbatim, over the original selection asked afresh. */
function oldLoad(ctx: PolicyContext, call: PolicyToolCall): void {
  if (call.name === "tool_search" || call.name === "update_task_state") return;
  if ((ctx.state.loadedTools ?? []).includes(call.name)) return;
  if (!ctx.tools.some((t) => t.function?.name === call.name)) return;
  if (legacySelectedTools(ctx, ctx.tools).some((t) => t.function?.name === call.name)) return;
  ctx.state.loadedTools = [...(ctx.state.loadedTools ?? []), call.name];
}

/** The old `toolSearchAnswer` for `tool_search`, verbatim, over the original selection asked afresh. */
function oldSearch(ctx: PolicyContext, args: Record<string, unknown>): unknown {
  const advertised = new Set(legacySelectedTools(ctx, ctx.tools).map((t) => t.function.name));
  const found = runToolSearch(ctx.tools, advertised, args);
  if (found.load.length > 0) ctx.state.loadedTools = [...new Set([...(ctx.state.loadedTools ?? []), ...found.load])];
  return found.data;
}

const names = (tools: readonly ToolSchema[] | void) => (tools ?? []).map((t) => t.function.name);

describe("regression: the turn's selection answers what the original selection answered", () => {
  for (const fixture of FIXTURES) {
    it(`regression: ${fixture.name} — the same advertised tools, asked again and again`, async () => {
      const ctx = fixture.ctx();
      for (let ask = 0; ask < 3; ask++) expect(names(await toolsHook.select(ctx, ctx.tools))).toEqual(names(legacySelectedTools(ctx, ctx.tools)));
    });

    it(`regression: ${fixture.name} — a dispatched call loads exactly what the old path loaded`, () => {
      const before = fixture.ctx();
      const after = fixture.ctx();
      for (const [i, name] of fixture.calls.entries()) {
        const call = { id: `d${i}`, name, args: {} };
        oldLoad(before, call);
        toolsHook.beforeDispatch?.(after, call);
        expect(after.state.loadedTools).toEqual(before.state.loadedTools);
      }
    });

    it(`regression: ${fixture.name} — tool_search answers and loads what the old path did`, () => {
      for (const args of [{ query: "open an incident" }, { query: "key results update", limit: 2 }, { query: "bulk operation" }, { query: "" }]) {
        const before = fixture.ctx();
        const after = fixture.ctx();
        // Two searches in one turn: the second reads the selection the first's load changed.
        for (let ask = 0; ask < 2; ask++) {
          const old = oldSearch(before, args);
          const now = toolsHook.meta?.(after, { id: `s${ask}`, name: "tool_search", args });
          expect(now?.data).toEqual(old);
          expect(after.state.loadedTools).toEqual(before.state.loadedTools);
        }
      }
    });
  }

  it("regression: the pins are the old full walk's, over every fixture, asked twice, then after a load and an appended row", () => {
    for (const fixture of FIXTURES) {
      const ctx = fixture.ctx();
      expect(pinnedNames(ctx)).toEqual(legacyPinnedNames(ctx));
      expect(pinnedNames(ctx)).toEqual(legacyPinnedNames(ctx));
      ctx.state.loadedTools = [...(ctx.state.loadedTools ?? []), "builtin_incidents_open"];
      (ctx.messages as unknown[]).push(assistant("web_fetch", "read_file"));
      expect(pinnedNames(ctx)).toEqual(legacyPinnedNames(ctx));
    }
  });

  it("regression: a new turn (step) is selected afresh, and its inputs changing within a turn are seen", async () => {
    const ctx = ctxOf({ messages: [assistant("read_file")] });
    const first = names(await toolsHook.select(ctx, ctx.tools));
    const nextTurn = { ...ctx, step: ctx.step + 1, policy: { ...ctx.policy, role: "plan" } };
    expect(names(await toolsHook.select(nextTurn, nextTurn.tools))).toEqual(names(legacySelectedTools(nextTurn, nextTurn.tools)));
    // Same turn, the role moved (the forced-turn ladder's hand-off) and a gate was added in place: both are read.
    const moved = { ...nextTurn, policy: { ...nextTurn.policy, role: "code", approvalGates: [] } };
    expect(names(await toolsHook.select(moved, moved.tools))).toEqual(first);
    (moved.policy.approvalGates as unknown[]).push({ id: "g", tool: "read_file", effect: "block" });
    expect(names(await toolsHook.select(moved, moved.tools))).toEqual(names(legacySelectedTools(moved, moved.tools)));
    expect(names(await toolsHook.select(moved, moved.tools))).not.toContain("read_file");
  });
});

describe("selection runs per dispatched call", () => {
  /** A turn of `calls` dispatched calls, each named in the turn's assistant row. */
  const turnOf = (calls: number, oversized: boolean) => {
    // The oversized turn calls the first 40 bulk tools, which the trimmed selection keeps (catalog-order backfill), so no call loads one.
    const called = Array.from({ length: calls }, (_, i) => (oversized ? MANY[i % 40]! : CATALOG[i % CATALOG.length]!).function.name);
    const messages = [assistant(...(oversized ? MANY.map((t) => t.function.name) : []), ...called)];
    return { ctx: () => ctxOf({ tools: oversized ? [...CATALOG, ...MANY] : CATALOG, messages }), called };
  };

  for (const calls of [20, 200]) {
    for (const oversized of [false, true]) {
      it(`before: ${calls} calls run the selector ${calls} times; after: once for the turn (${oversized ? "oversized" : "whole"} catalog)`, () => {
        const turn = turnOf(calls, oversized);
        counted.selections = 0;
        const old = turn.ctx();
        for (const [i, name] of turn.called.entries()) oldLoad(old, { id: `o${i}`, name, args: {} });
        expect(counted.selections).toBe(calls);
        counted.selections = 0;
        const now = turn.ctx();
        for (const [i, name] of turn.called.entries()) toolsHook.beforeDispatch?.(now, { id: `n${i}`, name, args: {} });
        expect(counted.selections).toBe(1);
        expect(now.state.loadedTools).toEqual(old.state.loadedTools);
      });
    }
  }

  it("a turn is re-selected once more when a call changes the pins (a loaded tool), never per call", () => {
    const turn = turnOf(4, true);
    const ctx = turn.ctx();
    counted.selections = 0;
    toolsHook.beforeDispatch?.(ctx, { id: "a", name: turn.called[0]!, args: {} });
    toolsHook.meta?.(ctx, { id: "s", name: "tool_search", args: { query: "open an incident" } });
    expect(counted.selections).toBe(1);
    // tool_search loaded a tool: the pins changed, so the next question reads a fresh selection, once.
    toolsHook.beforeDispatch?.(ctx, { id: "b", name: turn.called[1]!, args: {} });
    toolsHook.beforeDispatch?.(ctx, { id: "c", name: turn.called[2]!, args: {} });
    expect(ctx.state.loadedTools).toContain("builtin_incidents_open");
    expect(counted.selections).toBe(2);
  });
});
