/**
 * What a run does with the hold it placed on a shared ledger when the turn it was held for never settles: returned when no request
 * was sent or the request failed; FORFEITED (charged as an estimate) when an abort cut off a request that was out, because the
 * provider may still bill it. And how big a hold is asked for: the turn's own transcript and reply.
 */
import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { defaultPolicyModules, localSpendMeter, runAgent, type ModelCompletion, type RunEvent, type RunPolicy, type RunPorts, type SpendMeter, type TurnSize } from "../../src/index.js";
import { usdBudget } from "../../src/policy/budget/usd.js";
import { SYNTHESIS_MAX_TOKENS } from "../../src/runSynthesis.js";
import { TEST_POLICY } from "../support/policyContext.js";

const eviction = new Error("Durable Object reset because its code was updated.");
const tool: ModelCompletion = { content: "", toolCalls: [{ id: "a", name: "list_files", arguments: "{}" }] };
const task = (prompt = "Do the work.") => ({ prompt, dispatch: { source: "chat" as const } });
const withUsd = (budgets: RunPolicy["budgets"] = {}): RunPolicy => ({ ...TEST_POLICY, budgets: { ...budgets, usd: 1 } });
/** A model policy that names no cap on the reply (the role ladder's own caps are not under test here): only the fallbacks of the one reply-size rule apply. */
const noCap = { model: { ...defaultPolicyModules().model, resolve: () => ({ role: "chat" }) } };

/** A shared-ledger meter that always holds, and counts how each hold ended (and what size each was asked for). */
function spyMeter() {
  const spy = { released: 0, forfeited: 0, sizes: [] as Array<TurnSize | undefined> };
  const meter: SpendMeter = {
    ...localSpendMeter(),
    reserve: (size) => {
      spy.sizes.push(size);
      return { ok: true };
    },
    release: () => void (spy.released += 1),
    forfeit: () => void (spy.forfeited += 1),
  };
  return { meter, spy };
}

type Turn = ModelCompletion | Error | "hang";

/** A model that plays `turns` in order; a `"hang"` turn never answers, and rejects only when the run's signal aborts. */
function build(turns: Turn[], meter: SpendMeter, controller?: AbortController) {
  const events: RunEvent[] = [];
  let calls = 0;
  const hung: Array<() => void> = [];
  const ports: RunPorts = {
    model: {
      complete: (_request, signal) => {
        const turn = turns[Math.min(calls++, turns.length - 1)]!;
        if (turn instanceof Error) return Promise.reject(turn);
        if (turn !== "hang") return Promise.resolve(turn);
        return new Promise<ModelCompletion>((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new Error("The request was aborted.")));
          hung.forEach((notify) => notify());
        });
      },
    },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined, isResumable: (err) => err === eviction },
    events: { emit: (event) => void events.push(event) },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    spend: meter,
  };
  /** Resolves once a model request is hanging. */
  const hanging = () => new Promise<void>((resolve) => hung.push(resolve));
  return { ports, events, controller, hanging, calls: () => calls };
}

describe("a hold the turn never settled", () => {
  it("regression: a model error that is resumable returns the hold: nothing was billed that the run knows of", async () => {
    const { meter, spy } = spyMeter();
    const run = build([eviction], meter);
    const outcome = await runAgent({ task: task(), policy: withUsd(), ports: run.ports });
    expect(outcome.kind).toBe("failed");
    expect(spy.released).toBeGreaterThanOrEqual(1);
    expect(spy.forfeited).toBe(0);
  });

  it("regression: an abort while the request is out forfeits the hold (charged as an estimate), and does not return it", async () => {
    const { meter, spy } = spyMeter();
    const controller = new AbortController();
    const run = build(["hang"], meter, controller);
    const hanging = run.hanging();
    const outcome = runAgent({ task: task(), policy: withUsd(), ports: run.ports, signal: controller.signal });
    await hanging;
    controller.abort();
    expect((await outcome).kind).toBe("failed");
    expect(spy.forfeited).toBe(1);
    expect(spy.released).toBe(0);
  });

  it("an abort that came before any request was sent forfeits nothing", async () => {
    const { meter, spy } = spyMeter();
    const controller = new AbortController();
    controller.abort();
    const run = build([{ content: "Done." }], meter);
    await runAgent({ task: task(), policy: withUsd(), ports: run.ports, signal: controller.signal });
    expect(spy.forfeited).toBe(0);
  });
});

describe("usdBudget.forfeit", () => {
  it("forfeits through the meter; a meter that cannot forfeit at least returns the hold; beforeTurn passes the turn's size on", () => {
    const { meter, spy } = spyMeter();
    const budget = usdBudget(1, meter)!;
    budget.beforeTurn({ inputTokens: 7, maxOutputTokens: 3 });
    budget.forfeit();
    expect(spy.sizes).toEqual([{ inputTokens: 7, maxOutputTokens: 3 }]);
    expect(spy.forfeited).toBe(1);
    let released = 0;
    usdBudget(1, { ...localSpendMeter(), release: () => void (released += 1) })!.forfeit();
    expect(released).toBe(1);
  });
});

describe("the forced final turn's hold", () => {
  const spent = (): RunPolicy => withUsd({ steps: 1 });

  it("regression: a resumable error thrown inside the synthesis returns the hold, and the run fails with the cause", async () => {
    const { meter, spy } = spyMeter();
    const run = build([tool, eviction], meter);
    const outcome = await runAgent({ task: task(), policy: spent(), ports: run.ports });
    expect(outcome).toMatchObject({ kind: "failed", cause: eviction });
    // One return at the end of the loop, one in the synthesis' own catch.
    expect(spy.released).toBe(2);
    expect(spy.forfeited).toBe(0);
  });

  it("regression: an abort inside the synthesis forfeits its hold", async () => {
    const { meter, spy } = spyMeter();
    const controller = new AbortController();
    const run = build([tool, "hang"], meter, controller);
    const hanging = run.hanging();
    const outcome = runAgent({ task: task(), policy: spent(), ports: run.ports, signal: controller.signal });
    await hanging;
    controller.abort();
    await outcome;
    expect(spy.forfeited).toBe(1);
  });

  it("regression: a synthesis the ledger refuses emits budget.contained, like the main loop", async () => {
    let reserves = 0;
    const meter: SpendMeter = { ...localSpendMeter(), reserve: () => (++reserves === 1 ? { ok: true } : { ok: false, remainingMc: 0, neededMc: 1 }), release: () => undefined };
    const run = build([tool], meter);
    await runAgent({ task: task(), policy: spent(), ports: run.ports });
    const contained = run.events.filter((event) => event.kind === "budget.contained");
    expect(contained).toHaveLength(1);
    expect(contained[0]).toMatchObject({ text: expect.stringContaining("shared spend budget") });
  });
});

describe("a hold is asked for at the turn's size", () => {
  it("regression: a 120k-token transcript asks for its own size", async () => {
    const { meter, spy } = spyMeter();
    const run = build([{ content: "Done." }], meter);
    await runAgent({ task: task("word ".repeat(100_000)), policy: withUsd(), ports: run.ports });
    expect(spy.sizes[0]!.inputTokens).toBeGreaterThan(100_000);
  });

  it("a small transcript asks for a small size", async () => {
    const { meter, spy } = spyMeter();
    const run = build([{ content: "Done." }], meter);
    await runAgent({ task: task(), policy: withUsd(), ports: run.ports });
    expect(spy.sizes[0]!.inputTokens).toBeLessThan(20_000);
  });

  it("regression: the surface's declared reply size sizes the hold but is NEVER sent as max_tokens (a default cap would truncate a large tool-call reply)", async () => {
    const { meter, spy } = spyMeter();
    const run = build([{ content: "Done." }], meter);
    const seen: Array<number | undefined> = [];
    const complete = run.ports.model.complete;
    run.ports.model.complete = (request, signal) => (seen.push(request.maxTokens), complete(request, signal));
    await runAgent({ task: task(), policy: withUsd({ replyTokens: 3_000 }), ports: run.ports, modules: noCap });
    expect(seen[0]).toBeUndefined();
    expect(spy.sizes[0]!.maxOutputTokens).toBe(3_000);
  });

  it("regression: the hold's reply side is the serving model's known output ceiling when the transport knows it, over the declared default", async () => {
    const { meter, spy } = spyMeter();
    const run = build([{ content: "Done." }], meter);
    run.ports.model.maxOutput = () => 64_000;
    const seen: Array<number | undefined> = [];
    const complete = run.ports.model.complete;
    run.ports.model.complete = (request, signal) => (seen.push(request.maxTokens), complete(request, signal));
    const onBigModel = { model: { ...noCap.model, resolve: () => ({ role: "chat", model: "big-model" }) } };
    await runAgent({ task: task(), policy: withUsd({ replyTokens: 3_000 }), ports: run.ports, modules: onBigModel });
    expect(spy.sizes[0]!.maxOutputTokens).toBe(64_000);
    expect(seen[0]).toBeUndefined();
  });

  it("regression: the hold counts the volatile tail (the context pack rides every request), not just the transcript", async () => {
    const sizeWith = async (content: string) => {
      const { meter, spy } = spyMeter();
      const run = build([{ content: "Done." }], meter);
      run.ports.context = { pack: () => ({ focus: [], facts: [{ key: "notes", content }], recall: [] }) };
      await runAgent({ task: task(), policy: withUsd(), ports: run.ports });
      return spy.sizes[0]!.inputTokens!;
    };
    const small = await sizeWith("x");
    const large = await sizeWith("lorem ipsum ".repeat(4_000));
    // 48,000 characters of pack: at the estimator's rate that is thousands of tokens the request really carries.
    expect(large - small).toBeGreaterThan(8_000);
  });

  it("regression: the closing turn is held at the closing size: its prompt counts, and its reply is the synthesis cap", async () => {
    const { meter, spy } = spyMeter();
    const run = build([tool, { content: "Closing answer." }], meter);
    await runAgent({ task: task(), policy: withUsd({ steps: 1 }), ports: run.ports });
    expect(spy.sizes.at(-1)!.maxOutputTokens).toBe(SYNTHESIS_MAX_TOKENS);
  });

  it("regression: the closing turn's cost counts toward the run's own meter", async () => {
    let added = 0;
    const meter: SpendMeter = { ...localSpendMeter(), reserve: () => ({ ok: true }), release: () => undefined, add: () => void (added += 1) };
    const run = build([tool, { content: "Closing answer.", usage: { pricedMc: 5 } }], meter);
    await runAgent({ task: task(), policy: withUsd({ steps: 1 }), ports: run.ports });
    // The first turn is accrued by the loop; the closing turn's usage is accrued too.
    expect(added).toBe(2);
  });
});
