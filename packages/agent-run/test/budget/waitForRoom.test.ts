/**
 * A turn the shared ledger refuses ONLY because other runs' in-flight holds take what is left does not stop the run: the kernel WAITS
 * for room (holding nothing) and asks again, in the same transcript. It wakes on room, a cap change or a stop (a stop is then a
 * refusal for good: contained), and on the run's own cancel (clean: no hold, no forfeit). A run over its own cap, or on a stopped
 * ledger, is contained BEFORE any step work that costs (tool selection, compaction, the memory brief). One model decision serves a
 * step's hold and its request, and the hold's reply side is the ONE rule the workforce's admission uses.
 */
import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import {
  defaultPolicyModules,
  firstTurnReplyTokens,
  localSpendMeter,
  runAgent,
  type ModelCompletion,
  type ModelRequest,
  type RunEvent,
  type RunPolicy,
  type RunPorts,
  type SpendMeter,
  type TurnSize,
} from "../../src/index.js";
import { TEST_POLICY, schemas } from "../support/policyContext.js";

const task = { prompt: "Do the work.", dispatch: { source: "chat" as const } };
const withUsd = (budgets: RunPolicy["budgets"] = {}): RunPolicy => ({ ...TEST_POLICY, budgets: { ...budgets, usd: 1 } });
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

type Answer = "ok" | "waitable" | "final";

/** A shared-ledger meter whose reservations answer from `script` (then `ok`), and whose `waitForRoom` waits until `wake()` or the run's abort. */
function scriptedMeter(script: Answer[], extra: Partial<SpendMeter> = {}) {
  const spy = { reserves: 0, waits: 0, released: 0, forfeited: 0, sizes: [] as Array<TurnSize | undefined> };
  let wakeNow: () => void = () => undefined;
  const meter: SpendMeter = {
    ...localSpendMeter(),
    reserve: (size) => {
      spy.reserves += 1;
      spy.sizes.push(size);
      const answer = script.shift() ?? "ok";
      return answer === "ok" ? { ok: true } : { ok: false, remainingMc: 1, neededMc: 9, ...(answer === "waitable" ? { waitable: true as const } : {}) };
    },
    waitForRoom: (signal) =>
      new Promise<void>((resolve) => {
        spy.waits += 1;
        wakeNow = resolve;
        signal?.addEventListener("abort", () => resolve());
      }),
    release: () => void (spy.released += 1),
    forfeit: () => void (spy.forfeited += 1),
    ...extra,
  };
  return { meter, spy, wake: () => wakeNow() };
}

function build(meter: SpendMeter, answers: ModelCompletion[] = [{ content: "Done." }], platformTools?: readonly string[]) {
  const events: RunEvent[] = [];
  const requests: ModelRequest[] = [];
  let calls = 0;
  const ports: RunPorts = {
    model: { complete: async (request) => (requests.push(request), answers[Math.min(calls++, answers.length - 1)]!) },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: (event) => void events.push(event) },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    spend: meter,
    ...(platformTools
      ? {
          platform: {
            closed: true,
            verbatimText: true,
            schemas: () => schemas(platformTools),
            selection: { query: "", limit: 50, required: new Set<string>() },
            execute: async () => ({ data: { ok: true } }),
          },
        }
      : {}),
  };
  return { ports, events, requests, calls: () => calls };
}

describe("a turn refused only for others' holds waits for room", () => {
  it("regression: the kernel waits (no model call, nothing held), and on room asks again and goes on in the same run", async () => {
    const { meter, spy, wake } = scriptedMeter(["waitable", "ok"]);
    const run = build(meter);
    const outcome = runAgent({ task, policy: withUsd(), ports: run.ports });
    await tick();
    expect(spy.waits).toBe(1);
    expect(run.calls()).toBe(0);
    wake();
    expect(await outcome).toMatchObject({ kind: "finished" });
    expect(run.calls()).toBe(1);
    expect(spy.reserves).toBe(2);
    expect(run.events.some((event) => event.kind === "budget.contained")).toBe(false);
  });

  it("regression: a cancel during the wait aborts the run cleanly: no request, no forfeit", async () => {
    const { meter, spy } = scriptedMeter(["waitable"]);
    const run = build(meter);
    const controller = new AbortController();
    const outcome = runAgent({ task, policy: withUsd(), ports: run.ports, signal: controller.signal });
    await tick();
    controller.abort();
    expect(await outcome).toMatchObject({ kind: "failed" });
    expect(run.calls()).toBe(0);
    expect(spy.forfeited).toBe(0);
    expect(run.events.some((event) => event.kind === "budget.contained")).toBe(false);
  });

  it("regression: when the wake finds the refusal final (a stop), the run is contained with the budget's words, never kept waiting", async () => {
    const { meter, spy, wake } = scriptedMeter(["waitable", "final"]);
    const run = build(meter);
    const outcome = runAgent({ task, policy: withUsd(), ports: run.ports });
    await tick();
    wake();
    await outcome;
    expect(spy.waits).toBe(1);
    expect(run.calls()).toBe(0);
    expect(run.events.filter((event) => event.kind === "budget.contained")).toHaveLength(1);
  });

  it("a refusal that is final from the start is a containment, with no wait (as before)", async () => {
    const { meter, spy } = scriptedMeter(["final"]);
    const run = build(meter);
    await runAgent({ task, policy: withUsd(), ports: run.ports });
    expect(spy.waits).toBe(0);
    expect(run.events.filter((event) => event.kind === "budget.contained")).toHaveLength(1);
  });

  it("regression: a waitable refusal from a meter that cannot wait (no waitForRoom) is final: contained, never a spin", async () => {
    const { meter, spy } = scriptedMeter(["waitable"], { waitForRoom: undefined });
    const run = build(meter);
    await runAgent({ task, policy: withUsd(), ports: run.ports });
    expect(spy.reserves).toBe(1);
    expect(run.calls()).toBe(0);
    expect(run.events.filter((event) => event.kind === "budget.contained")).toHaveLength(1);
  });

  it("regression: the closing turn waits too, instead of settling the run on a refusal that was not final", async () => {
    // One step of tool use, then the forced closing turn, whose hold is refused once for a peer's hold.
    const { meter, spy, wake } = scriptedMeter(["ok", "waitable", "ok"]);
    const run = build(meter, [{ content: "", toolCalls: [{ id: "a", name: "list_files", arguments: "{}" }] }, { content: "Closing answer." }]);
    const outcome = runAgent({ task, policy: withUsd({ steps: 1 }), ports: run.ports });
    await tick();
    expect(spy.waits).toBe(1);
    wake();
    expect(await outcome).toMatchObject({ kind: "finished", output: "Closing answer." });
  });
});

describe("a contained run does no step work that costs", () => {
  const spies = () => {
    const seen = { compact: 0, brief: 0 };
    const base = defaultPolicyModules();
    return {
      seen,
      modules: {
        compaction: { compact: () => void (seen.compact += 1) },
        memory: { ...base.memory, brief: () => (seen.brief += 1, null) },
      },
    };
  };

  it("regression: a stopped ledger contains the run before compaction (which can summarize) and the memory brief", async () => {
    const { meter } = scriptedMeter(["final"], { halted: () => true });
    const { seen, modules } = spies();
    const run = build(meter);
    await runAgent({ task, policy: withUsd(), ports: run.ports, modules });
    expect(run.events.filter((event) => event.kind === "budget.contained")).toHaveLength(1);
    expect(seen).toEqual({ compact: 0, brief: 0 });
    expect(run.calls()).toBe(0);
  });

  it("regression: a run already over its own cap is contained before compaction and the memory brief", async () => {
    const { meter } = scriptedMeter([], { spentMc: () => 200_000 });
    const { seen, modules } = spies();
    const run = build(meter);
    await runAgent({ task, policy: withUsd(), ports: run.ports, modules });
    expect(run.events.filter((event) => event.kind === "budget.contained")).toHaveLength(1);
    expect(seen).toEqual({ compact: 0, brief: 0 });
  });

  it("a run that is not contained still compacts and briefs (the precheck changes nothing for it)", async () => {
    const { meter } = scriptedMeter([]);
    const { seen, modules } = spies();
    await runAgent({ task, policy: withUsd(), ports: build(meter).ports, modules });
    expect(seen.compact).toBeGreaterThan(0);
    expect(seen.brief).toBeGreaterThan(0);
  });
});

describe("one model decision per step", () => {
  /** The default model hook, with `resolve` replaced by one that counts its calls and caps a final turn differently. */
  const countingModel = () => {
    const counts = { resolves: 0 };
    const base = defaultPolicyModules().model;
    return { counts, model: { ...base, resolve: (ctx: Parameters<typeof base.resolve>[0]) => (counts.resolves += 1, { role: "chat", maxTokens: ctx.finalTurn === true ? 333 : 111 }) } };
  };

  it("regression: the model policy is asked once per turn, and the hold is sized to the decision the request carries", async () => {
    const { counts, model } = countingModel();
    const { meter, spy } = scriptedMeter([]);
    const run = build(meter);
    await runAgent({ task, policy: withUsd(), ports: run.ports, modules: { model } });
    expect(counts.resolves).toBe(1);
    expect(spy.sizes[0]!.maxOutputTokens).toBe(111);
    expect(run.requests[0]!.maxTokens).toBe(111);
  });

  it("regression: a guards-final turn's hold uses the same max tokens the request sends (the final-turn flag is in the one decision)", async () => {
    const { counts, model } = countingModel();
    const guards = { ...defaultPolicyModules().guards, finalTurn: () => true, finalTurnDone: () => undefined };
    const { meter, spy } = scriptedMeter([]);
    const run = build(meter);
    await runAgent({ task, policy: withUsd(), ports: run.ports, modules: { model, guards } });
    expect(counts.resolves).toBe(1);
    expect(run.requests[0]!.maxTokens).toBe(333);
    expect(spy.sizes[0]!.maxOutputTokens).toBe(333);
  });
});

describe("one reply-size rule for the kernel and for admission", () => {
  it("regression: the first turn's hold is the size `firstTurnReplyTokens` gives for the same policy, with and without tools (role cap included)", async () => {
    for (const tools of [undefined, ["list_files"]] as const) {
      const policy: RunPolicy = { ...withUsd({ replyTokens: 777 }), role: "code" };
      const { meter, spy } = scriptedMeter([]);
      const run = build(meter, [{ content: "Done." }], tools);
      await runAgent({ task, policy, ports: run.ports });
      expect(spy.sizes[0]!.maxOutputTokens).toBe(firstTurnReplyTokens(policy, run.ports.model, tools !== undefined));
    }
  });

  it("the transport's known ceiling is part of the same rule", async () => {
    const policy: RunPolicy = { ...withUsd({ replyTokens: 777 }), pinnedModel: "big" };
    const { meter, spy } = scriptedMeter([]);
    const run = build(meter);
    run.ports.model.maxOutput = () => 64_000;
    await runAgent({ task, policy, ports: run.ports });
    expect(spy.sizes[0]!.maxOutputTokens).toBe(firstTurnReplyTokens(policy, run.ports.model, false));
  });
});
