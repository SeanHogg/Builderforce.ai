/**
 * A3's `finish` through the kernel (VS Code chat #146477): verified → idle → finish → the
 * next turn advertises NO tools, sends no tool choice, keeps the run's role, is never judged
 * as a stall, and its answer — empty or narrative — finishes the run with no further step.
 */
import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { NO_PROGRESS_TURNS } from "@builderforce/agent-tools/run-guards";
import { runAgent, type ModelCompletion, type ModelRequest, type PlatformTools, type RunPorts } from "../../src/index.js";
import { TEST_POLICY, TEST_TASK, schemas } from "../support/policyContext.js";
import { finalSource } from "../../src/kernelHelpers.js";
import { createGuardsHook, type GuardPorts, type RunEvent } from "../../src/index.js";
import { freshState } from "../../src/runState.js";

const call = (name: string, args: Record<string, unknown>, id: string): ModelCompletion => ({ content: "", toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

async function runToFinish(final: ModelCompletion) {
  const script: ModelCompletion[] = [
    call("edit_file", { path: "src/a.ts", old_string: "x", new_string: "y" }, "e1"),
    call("run_tests", {}, "t1"),
    // Two idle stretches: the first verified trip only asks (a steer), the second finishes.
    ...Array.from({ length: 2 * NO_PROGRESS_TURNS }, (_, i) => call("git_status", {}, `g${i}`)),
    final,
    // Only ever the run-end synthesis a silent run gets (`synthesizeFinal`, no tools) — never a loop step.
    { content: "Changed src/a.ts; tests pass." },
  ];
  const requests: ModelRequest[] = [];
  let n = 0;
  const platform: PlatformTools = {
    closed: true,
    verbatimText: true,
    schemas: () => schemas(["edit_file", "run_tests", "git_status"]),
    selection: { query: "", limit: 50, required: new Set<string>() },
    execute: async () => ({ data: { ok: true } }),
  };
  const ports: RunPorts = {
    model: {
      complete: async (request) => {
        requests.push(request);
        const answer = script[n++];
        if (!answer) throw new Error("script exhausted — the run took a step after its final turn");
        return answer;
      },
    },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: () => undefined },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform,
  };
  const outcome = await runAgent({ task: TEST_TASK, policy: { ...TEST_POLICY, levers: ["a3_progress_detector"] }, ports });
  return { outcome, requests, finalAt: script.length - 2 };
}

/** A run whose surface answers every turn's menu with `menu` and whose delivery ledger always owes a ship rung. */
async function runWithOwedRung(menu: { tools: ReturnType<typeof schemas>; final?: true }) {
  const requests: ModelRequest[] = [];
  const restated: number[] = [];
  const accepted: Array<{ step: number; content: string }> = [];
  const platform: PlatformTools = {
    closed: true,
    verbatimText: true,
    schemas: () => schemas(["edit_file", "git_commit"]),
    selection: { query: "", limit: 50, required: new Set<string>() },
    execute: async () => ({ data: { ok: true } }),
    turn: async () => menu,
  };
  const ports: RunPorts = {
    model: {
      complete: async (request) => {
        requests.push(request);
        if (requests.length > 4) throw new Error("the run kept re-prompting");
        return { content: "Final report: src/a.ts changed; the commit is still open." };
      },
    },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: () => undefined },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform,
    delivery: {
      rungs: () => [{ id: "ship", applies: true, restate: ["Verify, self-review, then git_commit."], spent: "fall", onRestate: (n) => { restated.push(n); } }],
      finalAccepted: (turn) => { accepted.push(turn); },
    },
  };
  const outcome = await runAgent({ task: TEST_TASK, policy: TEST_POLICY, ports });
  return { outcome, requests, restated, accepted };
}

describe("regression: chat #128305 — a surface's own final (no-tools) menu", () => {
  it("regression: a surface `final` menu is never sent back by a delivery rung: its answer finishes the run, and the ledger is told", async () => {
    const { outcome, requests, restated, accepted } = await runWithOwedRung({ tools: [], final: true });
    expect(requests.length).toBe(1);
    expect(requests[0]!.tools ?? []).toEqual([]);
    expect(requests[0]!.toolChoice).toBeUndefined();
    expect(restated).toEqual([]);
    expect(outcome.kind).toBe("finished");
    expect(outcome.kind === "finished" ? outcome.output : "").toMatch(/Final report/);
    expect(accepted).toEqual([{ step: expect.any(Number), content: "Final report: src/a.ts changed; the commit is still open." }]);
  });

  it("a surface `final` menu advertises NO tools, whatever tools it carried", async () => {
    const { requests } = await runWithOwedRung({ tools: schemas(["git_commit"]), final: true });
    expect(requests[0]!.tools ?? []).toEqual([]);
  });

  it("an empty menu the surface did NOT mark final is still judged by the rung, and is never reported as final (the control)", async () => {
    const { requests, restated, accepted } = await runWithOwedRung({ tools: [] });
    expect(restated.length).toBeGreaterThan(0);
    expect(requests.length).toBeGreaterThan(1);
    expect(accepted).toEqual([]);
  });
});

describe("finalSource — who makes a turn final", () => {
  it("a surface `final` menu is the surface's, and never peeks or spends the guards' pending finish", () => {
    let asked = 0;
    expect(finalSource({ tools: [], final: true }, () => { asked += 1; return true; })).toBe("surface");
    expect(asked).toBe(0);
  });

  it("a final menu that is the guards' own forced finish passed through is \"forced\"; without a forced menu it is the surface's", () => {
    expect(finalSource({ tools: [], final: true }, () => true, { tools: [], final: true })).toBe("forced");
    expect(finalSource({ tools: [], final: true }, () => true)).toBe("surface");
  });

  it("a surface-forced (`required`) turn wins the step: the guards' finish is deferred (not final, so `finalTurnDone` is not called)", () => {
    let asked = 0;
    expect(finalSource({ tools: [], toolChoice: "required" }, () => { asked += 1; return true; })).toBeUndefined();
    expect(asked).toBe(0);
  });

  it("an ordinary menu is final only when the guards' A3 finish is due", () => {
    expect(finalSource({ tools: [] }, () => true)).toBe("guards");
    expect(finalSource(undefined, () => true)).toBe("guards");
    expect(finalSource({ tools: [] }, () => false)).toBeUndefined();
  });
});

describe("regression: chat #146477 — the final turn through the kernel", () => {
  for (const [name, final] of [["narrative", { content: "Changed src/a.ts; tests pass." }], ["empty", { content: "" }]] as const) {
    it(`regression: a ${name} final turn with no tools finishes the run, with no further step`, async () => {
      const { outcome, requests, finalAt } = await runToFinish(final);
      const last = requests[finalAt]!;
      expect(last.tools ?? []).toEqual([]);
      expect(last.toolChoice).toBeUndefined();
      expect(last.role).not.toBe("chat");
      expect(requests[finalAt - 1]!.tools?.length ?? 0).toBeGreaterThan(0);
      // Nothing after it offers a tool: a narrative answer ends the loop outright; an empty one gets only the run-end synthesis.
      expect(requests.length).toBe(name === "narrative" ? finalAt + 1 : finalAt + 2);
      expect(requests.slice(finalAt).every((r) => (r.tools ?? []).length === 0)).toBe(true);
      expect(outcome.state.guards.finishDue).toBeUndefined();
      expect(JSON.stringify(outcome)).not.toMatch(/Paused for a human/);
    });
  }
});

describe.each(["ide", "cloud"] as const)("%s deferred change blocker", (host) => {
  const report = { reason: "access_denied", evidence: "The workspace mount rejected writes.", nextAction: "Grant write access to the workspace." } as const;

  async function runBlockedTurn(answer: ModelCompletion, lateSteer?: string) {
    const requests: ModelRequest[] = [];
    const events: RunEvent[] = [];
    const dispatched: string[] = [];
    const asks: string[] = [];
    const policy = { ...TEST_POLICY, levers: ["a3_progress_detector"] as const, codeChangeTools: ["edit_file"], modelOptions: { startPhase: "code" as const } };
    const state = freshState(policy);
    let drained = false;
    const guards: GuardPorts = host === "cloud" ? { unverifiedChangeTools: ["edit_file"] } : {
      progress: {
        facts: {
          budgeted: () => true, codeChanged: () => false, progressed: () => false,
          canAskUser: () => true, obligationTools: () => [],
        },
        turns: { handOffTool: "hand_off", askTool: "ask_user", recordTurns: 1, reportBlocker: true },
      },
    };
    state.guards = host === "cloud" ? { finishDue: true, blockerTurn: "due" } : {
      forced: { due: { kind: "finish", trip: 3, signal: { kind: "no_progress", count: 4 }, note: "Stalled", verified: false } },
    };
    const ports: RunPorts = {
      model: { complete: async (request) => { requests.push(request); return answer; } },
      capabilities: { capabilities: new Set<Capability>() },
      store: { load: () => undefined, save: () => undefined },
      events: { emit: (event) => { events.push(event); } },
      steering: { drain: () => {
        if (!lateSteer || drained || requests.length !== 1) return [];
        drained = true;
        return [lateSteer];
      } },
      human: { ask: async (question) => { asks.push(question); return { kind: "paused" }; } },
      context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
      platform: {
        closed: true, verbatimText: true, schemas: () => schemas(["edit_file", "ask_user", "finish"]),
        selection: { query: "", limit: 50, required: new Set<string>() },
        execute: async (name) => { dispatched.push(name); return { data: { ok: true } }; },
      },
    };
    const outcome = await runAgent({ task: TEST_TASK, policy, ports, resume: state, maxSteps: 1, modules: { guards: createGuardsHook(guards) } });
    return { outcome, requests, events, dispatched, asks };
  }

  it("accepts only a typed blocker or an offered edit and records a valid blocker without further calls", async () => {
    const result = await runBlockedTurn(call("report_blocker", report, "block"));
    expect(result.requests).toHaveLength(1);
    expect(result.requests[0]?.toolChoice).toBe("required");
    expect(result.requests[0]?.tools?.map((tool) => tool.function.name)).toEqual(["edit_file", "report_blocker"]);
    expect(result.outcome).toMatchObject({ kind: "failed", blocker: report });
    expect(result.events.filter((event) => event.kind === "run.blocked")).toEqual([expect.objectContaining({ report })]);
    expect(result.dispatched).toEqual([]);
    expect(result.asks).toEqual([]);
  });

  it("dispatches a genuine edit and leaves verification for the next step", async () => {
    const result = await runBlockedTurn(call("edit_file", { path: "src/a.ts", old_string: "x", new_string: "y" }, "edit"));
    expect(result.outcome.kind).toBe("yielded");
    expect(result.dispatched).toEqual(["edit_file"]);
    expect(result.events.some((event) => event.kind === "run.blocked")).toBe(false);
  });

  it("redacts credentials before emitting or returning a blocker", async () => {
    const secret = "example-access-secret-0001";
    const withCredential = { ...report, evidence: `Authorization: Bearer ${secret}`, nextAction: `Remove Bearer ${secret}` };
    const result = await runBlockedTurn(call("report_blocker", withCredential, "block"));
    expect(result.outcome).toMatchObject({ kind: "failed", blocker: { reason: report.reason } });
    const event = result.events.find((row) => row.kind === "run.blocked");
    expect(event).toBeDefined();
    expect(JSON.stringify({ outcome: result.outcome, event })).not.toContain(secret);
  });

  it("keeps a late steering message in the resumable state instead of settling a blocker", async () => {
    const direction = "The workspace mount is writable now. Try the edit again.";
    const result = await runBlockedTurn(call("report_blocker", report, "block"), direction);
    expect(result.outcome.kind).toBe("yielded");
    expect(result.outcome.state.messages).toContainEqual(expect.objectContaining({ role: "user", content: direction }));
    expect(result.events.some((event) => event.kind === "run.blocked")).toBe(false);
  });

  it.each([
    ["a success claim", { content: "Done, no changes needed." }],
    ["a malformed report", call("report_blocker", { reason: "done", evidence: "N/A" }, "invalid")],
    ["an off-menu finish", call("finish", { summary: "Done." }, "finish")],
    ["a blocker mixed with an edit", { content: "", toolCalls: [...call("report_blocker", report, "block").toolCalls!, ...call("edit_file", { path: "src/a.ts" }, "edit").toolCalls!] }],
  ])("rejects %s without dispatching a tool", async (_kind, answer) => {
    const result = await runBlockedTurn(answer);
    expect(result.outcome).toMatchObject({ kind: "failed", reason: expect.stringContaining("The requested change was not made") });
    expect(result.events.some((event) => event.kind === "run.blocked")).toBe(false);
    expect(result.dispatched).toEqual([]);
  });
});
