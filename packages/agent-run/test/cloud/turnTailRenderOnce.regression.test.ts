/**
 * The volatile tail is rendered ONCE per kernel turn (`prepareTurn`): the spend hold, the request and the hand-off figure reuse
 * that render. It was rendered twice (the hold's `tailTokens`, then `completeTurn`) and estimated a third time (`measureTurnTail`).
 * The bytes sent and the hold's estimate are the ones the per-use renders made; a path nothing prepared (the closing synthesis, an
 * unprepared `completeTurn`, a host's admission) renders as it did.
 *
 * A render is observed as the focus file's `content` being read: `turnContextBlock` reads it twice per render and nothing else in
 * this package reads it, so the count holds whatever module does the rendering.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { volatileTail } from "@seanhogg/builderforce-memory/handoff";
import type { TurnContext } from "@builderforce/agent-loop";
import { initialRunPolicy } from "@builderforce/run-policy";
import { ModelTransportError, type ContextPack, type ModelCompletion, type ModelRequest, type RunMessage, type RunPorts, type TurnSize } from "../../src/contract.js";
import * as packEstimates from "../../src/policy/compaction/pack.js";
import { completeTurn, type TurnSelection } from "../../src/runTurn.js";
import { turnHoldSize } from "../../src/firstTurnSize.js";
import { defaultEstimateTokens } from "../../src/policy/compaction/pack.js";
import { composePolicyHooks } from "../../src/policy/index.js";
import { runAgent } from "../../src/runAgent.js";
import { freshState } from "../../src/runState.js";
import { synthesizeFinal } from "../../src/runSynthesis.js";
import { freshTally } from "../../src/telemetry/runTally.js";
import { renderTurnTail, turnContextBlock, withVolatileTail } from "../../src/turnContext.js";
import { closingSections, tailTokens } from "../../src/turnExtras.js";
import { measureTurnTail, preparedTail } from "../../src/turnTail.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const SIZES = [1_024, 10_240, 102_400];

/** A pack whose one focus file counts the reads of its content (two per render). The body ends in a newline the tail row trims. */
function countingPack(size: number, counter = { reads: 0 }): ContextPack & { counter: { reads: number } } {
  const body = "x".repeat(size - 1) + "\n";
  const file = { path: "src/focus.ts" } as { path: string; content?: string };
  Object.defineProperty(file, "content", { enumerable: true, get: () => { counter.reads += 1; return body; } });
  return { focus: [file], facts: [{ key: "codemap:area", content: "fact  " }], recall: ["retained context"], counter };
}

/** The tail exactly as the per-use renders built it before (`withVolatileTail`'s body, `tailTokens`' estimate). */
function originalTail(pack: ContextPack, brief: string | null, sections: readonly string[]) {
  const block = turnContextBlock(pack, brief, sections);
  const row = volatileTail([block]);
  return { rows: row ? [row] : [], blockTokens: block ? defaultEstimateTokens(block) : 0 };
}

/** `answer` (1-based call number) replaces the default reply when given; it may throw, as a transport does. */
function holdingPorts(pack: ContextPack, onAsk: (request: ModelRequest) => void, retry = false, answer?: (call: number) => ModelCompletion) {
  const holds: TurnSize[] = [];
  const requests: ModelRequest[] = [];
  const ports: RunPorts = {
    model: { complete: async (request) => {
      onAsk(request);
      requests.push(structuredClone(request));
      if (retry && requests.length === 1) throw new ModelTransportError("retry", 429);
      return answer ? answer(requests.length) : { content: "The review is complete." };
    } },
    capabilities: { capabilities: new Set() },
    store: { load: () => undefined, save() {} },
    events: { emit() {} },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => pack },
    spend: { spentMc: () => 0, unpricedCalls: () => 0, capMc: () => 1e9, add() {}, reserve: (turn?: TurnSize) => { if (turn) holds.push(turn); return { ok: true }; }, release() {} },
  };
  return { ports, holds, requests };
}

async function runOneTurn(size: number, retry = false) {
  const pack = countingPack(size);
  // The reads made by the time each request is sent (a checkpoint or the outcome row may read the pack after the turn).
  const readsAtAsk: number[] = [];
  const { ports, holds, requests } = holdingPorts(pack, () => { readsAtAsk.push(pack.counter.reads); }, retry);
  await runAgent({ task: { ...TEST_TASK, prompt: "Review the module" }, ports,
    policy: { ...TEST_POLICY, budgets: { usd: 100 }, modelStart: { model: "opus", strict: true } }, maxSteps: 1 });
  return { pack, holds, requests, readsAtAsk, renders: readsAtAsk[0]! / 2 };
}

describe("renderTurnTail", () => {
  it("renders the rows and the hold estimate the per-use renders made, at 1, 10 and 100 KB", () => {
    for (const size of SIZES) {
      for (const [brief, sections] of [[null, []], [" the brief ", ["### Assigned work\n- one", "  "]]] as const) {
        const pack = countingPack(size);
        const rendered = renderTurnTail(pack, brief, sections);
        const before = originalTail(pack, brief, sections);
        expect(JSON.stringify(rendered.rows)).toBe(JSON.stringify(before.rows));
        expect(JSON.stringify(rendered.rows)).toBe(JSON.stringify(withVolatileTail([], pack, brief, sections)));
        expect(rendered.blockTokens).toBe(before.blockTokens);
      }
    }
  });

  it("renders no row and no tokens for a pack, brief and sections that say nothing", () => {
    const rendered = renderTurnTail({ focus: [], facts: [], recall: [] }, null, ["  "]);
    expect(rendered).toEqual({ rows: [], blockTokens: 0, rowTokens: 0 });
  });

  it("measures the row as measureTurnTail does, so the hand-off figure is unchanged", () => {
    for (const size of SIZES) {
      const pack = countingPack(size);
      const rendered = renderTurnTail(pack, null, []);
      const measured: { tailTokens?: number } = {};
      measureTurnTail(measured, [...rendered.rows]);
      const prepared: { tailTokens?: number } = {};
      expect(preparedTail(prepared, rendered)).toBe(rendered.rows);
      expect(prepared).toEqual(measured);
      expect(rendered.rowTokens).toBe(measured.tailTokens);
    }
    const empty: { tailTokens?: number } = { tailTokens: 9 };
    preparedTail(empty, renderTurnTail({ focus: [], facts: [], recall: [] }, null));
    expect(empty).toEqual({});
  });
});

describe("tailTokens", () => {
  it("regression: the hold reads the turn's own render and sizes exactly as the per-use render did", () => {
    for (const size of SIZES) {
      const pack = countingPack(size);
      const extras = { brief: "brief", sections: ["### Assigned work\n- one"] };
      const rendered = renderTurnTail(pack, extras.brief, extras.sections);
      const reads = pack.counter.reads;
      expect(tailTokens(pack, { ...extras, rendered })).toBe(tailTokens(pack, extras));
      expect(pack.counter.reads - reads).toBe(2);
      const transcript: RunMessage[] = [{ role: "user", content: "Review the module" }];
      const hold = (tail: Parameters<typeof turnHoldSize>[0]["tail"]) => turnHoldSize({ transcript, tools: [], tail, maxOutputTokens: 8_192, model: "opus" });
      expect(hold({ pack, extras: { ...extras, rendered } })).toEqual(hold({ pack, extras }));
    }
  });

  it("renders the tail itself when nothing prepared it (a host's admission, the closing turn)", () => {
    const pack = countingPack(1_024);
    const tokens = tailTokens(pack, { brief: null, sections: [] });
    expect(pack.counter.reads).toBe(2);
    expect(tokens).toBe(originalTail(pack, null, []).blockTokens);
  });
});

describe("a kernel turn", () => {
  it("regression: renders the volatile tail once before the model is asked (was twice: the hold, then the request)", async () => {
    for (const size of SIZES) {
      const { renders } = await runOneTurn(size);
      expect(renders).toBe(1);
    }
  });

  it("regression: sends the same bytes and holds the same estimate as the per-use renders, at 1, 10 and 100 KB", async () => {
    for (const size of SIZES) {
      const { pack, holds, requests } = await runOneTurn(size);
      expect(requests).toHaveLength(1);
      const messages = requests[0]!.messages;
      const before = originalTail(pack, null, []);
      expect(JSON.stringify(messages.slice(-1))).toBe(JSON.stringify(before.rows));
      expect(holds).toHaveLength(1);
      const transcript = messages.slice(0, -1);
      const expected = turnHoldSize({ transcript, tools: requests[0]!.tools ?? [], tail: { pack, extras: { brief: null, sections: [] } }, maxOutputTokens: holds[0]!.maxOutputTokens, model: holds[0]!.model });
      expect(holds[0]).toEqual(expected);
    }
  });

  it("regression: a cascade retry within the turn reuses the one render and resends identical bytes", async () => {
    for (const size of SIZES) {
      const { pack, holds, requests, readsAtAsk, renders } = await runOneTurn(size, true);
      expect(requests).toHaveLength(2);
      expect(JSON.stringify(requests[1]!.messages)).toBe(JSON.stringify(requests[0]!.messages));
      expect(JSON.stringify(requests[0]!.messages.slice(-1))).toBe(JSON.stringify(originalTail(pack, null, []).rows));
      expect(renders).toBe(1);
      // The retry rendered nothing: no read between the first request and the second.
      expect(readsAtAsk).toEqual([2, 2]);
      expect(holds).toHaveLength(1);
    }
  });
});

describe("the closing synthesis", () => {
  it("regression: renders its own tail as before, with the same bytes and the same hold estimate", async () => {
    for (const size of SIZES) {
      const pack = countingPack(size);
      const { ports, requests } = holdingPorts(pack, () => {});
      const input = { task: TEST_TASK, policy: TEST_POLICY, ports };
      const state = freshState(TEST_POLICY);
      const transcript: RunMessage[] = [{ role: "user", content: "Review the module" }];
      const sections = closingSections(input, state);
      const before = originalTail(pack, null, sections);
      expect(tailTokens(pack, { brief: null, sections })).toBe(before.blockTokens);
      const reads = pack.counter.reads;
      await synthesizeFinal(input, state, composePolicyHooks(), transcript, pack, freshTally(), "Say what you found.");
      expect(pack.counter.reads - reads).toBe(2);
      expect(requests).toHaveLength(1);
      expect(JSON.stringify(requests[0]!.messages)).toBe(JSON.stringify([
        { role: "user", content: "Review the module" },
        ...before.rows,
        { role: "user", content: "Say what you found." },
      ]));
    }
  });
});

describe("estimates", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("withVolatileTail renders rows only: it takes no estimate; renderTurnTail takes the hold's and the hand-off's", () => {
    const pack = countingPack(102_400);
    const block = vi.spyOn(packEstimates, "defaultEstimateTokens");
    const row = vi.spyOn(packEstimates, "messageTokens");
    withVolatileTail([], pack, "brief", ["### Assigned work\n- one"]);
    expect(block).not.toHaveBeenCalled();
    expect(row).not.toHaveBeenCalled();
    expect(pack.counter.reads).toBe(2);
    renderTurnTail(pack, "brief", ["### Assigned work\n- one"]);
    expect(row).toHaveBeenCalledTimes(1);
    expect(block).toHaveBeenCalled();
  });
});

/** The text of a request's volatile tail (its last row). */
const tailText = (request: ModelRequest) => String(request.messages.at(-1)?.content ?? "");

describe("a run of several turns", () => {
  it("regression: each turn renders afresh, once, with that turn's sections", async () => {
    const pack = countingPack(10_240);
    let note = "first-turn-note";
    const readsAtAsk: number[] = [];
    const { ports, requests } = holdingPorts(pack, () => { readsAtAsk.push(pack.counter.reads); }, false, (call) => {
      // The surface's section changes once the first turn has been asked.
      note = "second-turn-note";
      return call === 1
        ? { content: "Reading it first.", toolCalls: [{ id: "c1", name: "read_file", arguments: JSON.stringify({ path: "src/focus.ts" }) }] }
        : { content: "The review is complete." };
    });
    ports.context.turnSections = () => [`### Surface note\n${note}`];
    await runAgent({ task: { ...TEST_TASK, prompt: "Review the module" }, ports,
      policy: { ...TEST_POLICY, budgets: { usd: 100 }, modelStart: { model: "opus", strict: true } }, maxSteps: 3 });
    expect(requests.length).toBeGreaterThanOrEqual(2);
    expect(tailText(requests[0]!)).toContain("first-turn-note");
    expect(tailText(requests[1]!)).toContain("second-turn-note");
    expect(tailText(requests[1]!)).not.toContain("first-turn-note");
    // One render (two reads) per turn: 2 by the first request, 2 more by the second.
    expect(readsAtAsk.slice(0, 2)).toEqual([2, 4]);
  });

  it("regression: a provider-failure retry is the next step, and it renders once more (not reused, not twice)", async () => {
    const pack = countingPack(10_240);
    const readsAtAsk: number[] = [];
    const { ports, requests } = holdingPorts(pack, () => { readsAtAsk.push(pack.counter.reads); }, false, (call) => {
      if (call === 1) throw Object.assign(new Error("503 Service Unavailable"), { failure: { type: "transport_failed", kind: "transport", status: 503 } });
      return { content: "The review is complete." };
    });
    await runAgent({ task: { ...TEST_TASK, prompt: "Review the module" }, ports,
      policy: { ...TEST_POLICY, budgets: { usd: 100 } }, maxSteps: 3 });
    expect(requests).toHaveLength(2);
    expect(readsAtAsk).toEqual([2, 4]);
    expect(JSON.stringify(requests[1]!.messages.slice(-1))).toBe(JSON.stringify(requests[0]!.messages.slice(-1)));
  });
});

describe("the coder re-ask", () => {
  /** A plan-role turn whose answer writes code: `completeTurn` re-asks it of the coder with the hand-off brief before the tail. */
  async function reask(prepared: boolean) {
    const pack = countingPack(10_240);
    const readsAtAsk: number[] = [];
    const { ports, requests } = holdingPorts(pack, () => { readsAtAsk.push(pack.counter.reads); }, false, (call) => call === 1
      ? { content: "Splitting the file now.", toolCalls: [{ id: "c1", name: "write_file", arguments: JSON.stringify({ path: "src/a.ts", content: "x" }) }] }
      : { content: "Done." });
    const policy = { ...TEST_POLICY, codeChangeTools: ["write_file"] };
    const input = { task: TEST_TASK, policy, ports };
    const state = freshState(policy);
    state.model = initialRunPolicy();
    const transcript: RunMessage[] = [{ role: "user", content: "Split the module" }];
    const rendered = prepared ? renderTurnTail(pack, null, []) : undefined;
    const readsBefore = pack.counter.reads;
    const made: TurnSelection = {
      // A turn that offers no tools takes the chat role (`turnFields`), and only an analysis turn is re-asked.
      tools: schemas(["write_file"]),
      extras: { brief: null, sections: [], ...(rendered ? { rendered } : {}) },
      decision: { value: { model: "planner", role: "plan" } as never },
    };
    const ctx = { messages: transcript, step: 0, stepInCall: 0, signal: undefined } as unknown as TurnContext<RunMessage>;
    await completeTurn(input, state, composePolicyHooks(), ctx, [], transcript, pack, made);
    return { pack, requests, readsAtAsk, readsBefore, rendered, state };
  }

  it("regression: a prepared turn's re-ask reuses its one render: no read in completeTurn, the brief precedes the same tail", async () => {
    const { requests, readsAtAsk, readsBefore, rendered, state } = await reask(true);
    expect(requests).toHaveLength(2);
    expect(readsBefore).toBe(2);
    expect(readsAtAsk).toEqual([2, 2]);
    const tail = JSON.stringify(rendered!.rows);
    expect(JSON.stringify(requests[0]!.messages.slice(-1))).toBe(tail);
    expect(JSON.stringify(requests[1]!.messages.slice(-1))).toBe(tail);
    expect(requests[1]!.messages).toHaveLength(requests[0]!.messages.length + 1);
    expect(requests[1]!.messages.at(-2)?.role).toBe("user");
    expect(state.tailTokens).toBe(rendered!.rowTokens);
  });

  it("regression: an unprepared turn renders once in completeTurn, as before, and its re-ask reuses that render", async () => {
    const { pack, requests, readsAtAsk, readsBefore, state } = await reask(false);
    expect(requests).toHaveLength(2);
    expect(readsBefore).toBe(0);
    expect(readsAtAsk).toEqual([2, 2]);
    const before = originalTail(pack, null, []);
    expect(JSON.stringify(requests[0]!.messages.slice(-1))).toBe(JSON.stringify(before.rows));
    expect(JSON.stringify(requests[1]!.messages.slice(-1))).toBe(JSON.stringify(before.rows));
    const measured: { tailTokens?: number } = {};
    measureTurnTail(measured, [...before.rows]);
    expect(state.tailTokens).toBe(measured.tailTokens);
  });
});
