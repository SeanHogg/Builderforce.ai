/**
 * regression: a verified reply's decision is its own `verified_reply` span, so the surface's close-out inside it is counted ONCE
 * (one `close_out` span for its step, where the decision span used to be a second `close_out`). The finish decisions themselves
 * are unchanged by the close-out port.
 */
import { describe, expect, it, vi } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { openRun, type CloseOutPort, type ModelCompletion, type RunEvent, type RunPorts, type WorkflowMetric } from "../../src/index.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const HOLD = "Epic #6902 is still in_progress: continue executing.";
const call = (id: string, name: string, args: Record<string, unknown>): ModelCompletion => ({ content: "", toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

function harness(script: ModelCompletion[], closed: boolean) {
  let n = 0;
  const events: RunEvent[] = [];
  const spans: WorkflowMetric[] = [];
  const ports: RunPorts = {
    model: { complete: async () => script[n++] ?? { content: "done" } },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: (e) => { events.push(e); }, workflow: (m) => { if (m.status !== "running") spans.push(m); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform: {
      closed,
      verbatimText: true,
      schemas: () => schemas(["write_file", "run_command"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async () => ({ data: { ok: true, exitCode: 0 } }),
    },
  };
  return { ports, events, spans, models: () => n };
}

describe("regression: the verified reply's close-out is counted once", () => {
  it("a verified-reply step records exactly one close_out span and one verified_reply span", async () => {
    const { ports, spans, models } = harness([
      call("w", "write_file", { path: "a.ts", content: "ok" }),
      call("check", "run_command", { command: "npm test" }),
    ], true);
    const closeOut = vi.fn<CloseOutPort>(async () => undefined);
    const policy = { ...TEST_POLICY, ship: { mode: "leave_uncommitted", source: "project_settings", merge: "never", review: "none" } as const };
    const outcome = await openRun({ task: { ...TEST_TASK, prompt: "Fix a.ts, then run npm test." }, policy, ports, surface: { closeOut } });
    expect(outcome).toMatchObject({ kind: "finished", output: expect.stringContaining("npm test") });
    expect(models()).toBe(2);
    expect(closeOut).toHaveBeenCalledTimes(1);
    const reply = spans.filter((m) => m.operation === "verified_reply");
    expect(reply).toHaveLength(1);
    expect(reply[0]!.counters?.modelTurnsAvoided).toBe(1);
    const closeOuts = spans.filter((m) => m.operation === "close_out");
    expect(closeOuts).toHaveLength(1);
    expect(closeOuts[0]!.step).toBe(reply[0]!.step);
    expect(closeOuts[0]!.counters?.modelTurnsAvoided).toBeUndefined();
  });

  it("the finish decisions are identical with and without a close-out port", async () => {
    const script = (): ModelCompletion[] => [
      call("f1", "finish", { summary: "Implemented src/a.ts." }),
      call("f2", "finish", { summary: "Implemented src/a.ts." }),
      { content: "Implemented src/a.ts." },
    ];
    const decide = async (withPort: boolean) => {
      const { ports, events, models } = harness(script(), false);
      const holds = [HOLD, null];
      const openWork = async () => holds.shift() ?? null;
      const closeOut: CloseOutPort = async () => undefined;
      const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports, surface: withPort ? { finish: { openWork }, closeOut } : { finish: { openWork } } });
      const decisions = events.filter((e) => e.kind === "finish.blocked" || e.kind === "run.finished");
      return { kind: outcome.kind, output: outcome.kind === "finished" ? outcome.output : undefined, decisions, models: models() };
    };
    expect(await decide(true)).toEqual(await decide(false));
  });
});
