/**
 * regression: a run whose store keeps nothing (`RunStore.durable: false`) stays in ONE kernel loop. Every host used to leave and
 * re-enter the kernel after each step, also where no checkpoint was kept. A durable store still stops once a step.
 *
 * Each scenario runs on both store kinds and must match in everything but the per-tick bookkeeping: the requests (messages, tools,
 * model, tool choice), the events, the transcript, the outcome and the saved state.
 */
import { describe, expect, it, vi } from "vitest";
import type { Capability, PolicyGate } from "@builderforce/agent-tools";
import { createPauseGate } from "@builderforce/agent-loop";
import {
  defaultPolicyModules, localSpendMeter, openRun, runAgent, TRUNCATED_CONTINUE_DIRECTIVE,
  type CloseOutPort, type ModelCompletion, type ModelRequest, type OpenRunInput, type RunAgentInput, type RunEvent, type RunOutcome, type RunPorts, type RunState, type WorkflowMetric,
} from "../../src/index.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

type Turn = ModelCompletion | Error;
type Kind = "durable" | "non-durable";
interface Host {
  ports: RunPorts;
  requests: unknown[];
  events: RunEvent[];
  saves: RunState[];
  spans: WorkflowMetric[];
}

const tool = (id: string, name: string, args: Record<string, unknown> = {}) => ({ id, name, arguments: JSON.stringify(args) });
const calling = (content: string, ...toolCalls: ReturnType<typeof tool>[]): ModelCompletion => ({ content, toolCalls });
const write = (n: number): ModelCompletion => calling("", tool(`a${n}`, "write_file", { path: `src/a${n}.ts`, content: "x" }), tool(`b${n}`, "write_file", { path: `src/b${n}.ts`, content: "y" }));
const DONE: ModelCompletion = { content: "Implemented the files." };
const providerDown = () => Object.assign(new Error("503 Service Unavailable"), { failure: { type: "transport_failed", kind: "transport", status: 503 } });

function hostOf(kind: Kind, script: Turn[], over: Partial<RunPorts> = {}): Host {
  let n = 0;
  const host = { requests: [] as unknown[], events: [] as RunEvent[], saves: [] as RunState[], spans: [] as WorkflowMetric[] };
  const ports: RunPorts = {
    model: {
      complete: async (request: ModelRequest) => {
        const { messages, tools, ...rest } = request;
        host.requests.push(JSON.parse(JSON.stringify({ ...rest, messages, tools: (tools ?? []).map((t) => t.function.name) })));
        const turn = script[n++] ?? DONE;
        if (turn instanceof Error) throw turn;
        return turn;
      },
    },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: (state) => { host.saves.push(state); }, ...(kind === "non-durable" ? { durable: false as const } : {}) },
    events: { emit: (e) => { host.events.push(e); }, workflow: (m) => { if (m.status !== "running") host.spans.push(m); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    extensions: {
      schemas: () => schemas(["finish"]),
      handles: (name) => name === "finish",
      dispatch: async (_name, args) => ({ data: { ok: true }, control: { kind: "finish", summary: String(args.summary ?? "") } }),
    },
    platform: {
      closed: true, verbatimText: true,
      schemas: () => schemas(["read_file", "write_file", "exec"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async () => ({ data: { ok: true } }),
    },
    ...over,
  };
  return { ...host, ports };
}

const kernelEntries = (host: Host) => host.spans.filter((m) => m.stage === "kernel" && !m.operation).length;

/** The state without the per-tick bookkeeping: the collected spans and the kernel entries they count. */
function stateOf(state: RunState) {
  const { spans: _spans, spansStartedAt: _at, spansDropped: _dropped, invocations: _invocations, ...kept } = JSON.parse(JSON.stringify(state)) as RunState;
  return kept;
}
function endingOf(outcome: RunOutcome) {
  const { state, evidence: _evidence, ...rest } = outcome as RunOutcome & { evidence?: unknown };
  return { ...rest, state: stateOf(state) };
}

/** What one scenario did on one store kind. `setup` builds fresh ports and inputs, so nothing is shared between the two. */
type Setup = (kind: Kind) => { host: Host; input?: Partial<OpenRunInput> };
const open = ({ host, input }: ReturnType<Setup>): Promise<RunOutcome> => openRun({ task: TEST_TASK, policy: TEST_POLICY, ...input, ports: host.ports });

async function onBoth(setup: Setup) {
  const stepped = setup("durable");
  const steppedOutcome = await open(stepped);
  const single = setup("non-durable");
  const outcome = await open(single);
  expect(single.host.requests).toEqual(stepped.host.requests);
  expect(single.host.events).toEqual(stepped.host.events);
  expect(endingOf(outcome)).toEqual(endingOf(steppedOutcome));
  return { stepped: stepped.host, single: single.host, outcome, steppedOutcome };
}

describe("regression: how often the kernel is entered", () => {
  it.each([1, 3, 12])("a %i-step run enters it once on a non-durable store, once a step on a durable one", async (steps) => {
    const { stepped, single, outcome } = await onBoth((kind) => ({ host: hostOf(kind, [...Array.from({ length: steps - 1 }, (_, i) => write(i)), DONE]) }));
    expect(outcome).toMatchObject({ kind: "finished", output: DONE.content });
    expect(single.requests).toHaveLength(steps);
    expect(kernelEntries(single)).toBe(1);
    expect(single.saves).toHaveLength(1);
    expect(outcome.state.invocations).toBe(1);
    expect(kernelEntries(stepped)).toBe(steps);
    expect(stepped.saves).toHaveLength(steps);
  });

  it("a durable run resumes from any checkpoint it saved, to the same end", async () => {
    const script = () => [write(0), write(1), write(2), DONE];
    const whole = hostOf("durable", script());
    const ended = await open({ host: whole });
    for (const at of [0, 1, 2]) {
      const rest = hostOf("durable", script().slice(at + 1));
      const outcome = await open({ host: rest, input: { resume: JSON.parse(JSON.stringify(whole.saves[at])) as RunState } });
      expect(rest.requests).toEqual(whole.requests.slice(at + 1));
      expect({ kind: outcome.kind, step: outcome.state.step, messages: outcome.state.messages }).toEqual({ kind: ended.kind, step: ended.state.step, messages: ended.state.messages });
    }
  });
});

describe("regression: what crosses a step without leaving the kernel", () => {
  it("an earlier step's narration is never the run's answer: a finish that says nothing asks for the closing turn", async () => {
    const { single, outcome } = await onBoth((kind) => ({ host: hostOf(kind, [
      { ...write(0), content: "I will write the files first." },
      calling("", tool("f", "finish", { summary: "" })),
      { content: "Both files are written." },
    ]) }));
    expect(single.requests).toHaveLength(3);
    expect(outcome).toMatchObject({ kind: "finished", output: "Both files are written." });
  });

  it("the catalog is asked at every step, so a tool the surface withdraws is gone from the next request", async () => {
    const { single } = await onBoth((kind) => {
      const host = hostOf(kind, [write(0), write(1), DONE]);
      host.ports.platform = { ...host.ports.platform!, schemas: () => schemas(host.requests.length === 0 ? ["write_file", "read_file"] : ["write_file"]) };
      return { host };
    });
    const menus = (single.requests as { tools: string[] }[]).map((r) => r.tools.includes("read_file"));
    expect(menus).toEqual([true, false, false]);
  });

  it("a provider failure the policy re-asks takes the next step", async () => {
    const { single, outcome } = await onBoth((kind) => ({ host: hostOf(kind, [write(0), providerDown(), write(1), DONE]) }));
    expect(outcome.kind).toBe("finished");
    expect(single.requests).toHaveLength(4);
  });

  it("a forced turn the provider failed is taken again, never decided a second time", async () => {
    const drive = async (stepped: boolean) => {
      const host = hostOf("non-durable", [providerDown(), write(0), DONE]);
      const forcedTurn = vi.fn(async (_ctx: unknown, env: { select(): Promise<ReturnType<typeof schemas>> }) => ({ selected: (await env.select()).slice(0, 1) }));
      const modules = { guards: { ...defaultPolicyModules().guards, forcedTurn } } as unknown as RunAgentInput["modules"];
      const input: RunAgentInput = { task: TEST_TASK, policy: TEST_POLICY, ports: host.ports, modules };
      let outcome = await runAgent(input, stepped ? 1 : Infinity);
      while (outcome.kind === "yielded") outcome = await runAgent({ ...input, resume: outcome.state }, 1);
      return { requests: host.requests, decided: forcedTurn.mock.calls.length, kind: outcome.kind };
    };
    const single = await drive(false);
    expect(single).toEqual(await drive(true));
    // Three requests, and the first two are the same forced turn.
    expect(single).toMatchObject({ kind: "finished", decided: 2 });
    expect(single.requests).toHaveLength(3);
  });

  it("the failure breaker counts across steps", async () => {
    const { outcome } = await onBoth((kind) => {
      const host = hostOf(kind, Array.from({ length: 9 }, (_, i) => calling("", tool(`x${i}`, "exec", { command: `run ${i}` }))));
      host.ports.platform = { ...host.ports.platform!, execute: async () => ({ data: { ok: false, error: "boom" }, isError: true }) };
      return { host };
    });
    expect(outcome.state.step).toBe(5);
  });

  it("the run's own step cap ends it at the same step", async () => {
    const { outcome } = await onBoth((kind) => ({ host: hostOf(kind, [write(0), write(1), write(2), { content: "" }]), input: { policy: { ...TEST_POLICY, budgets: { steps: 3 } } } }));
    expect(outcome.state.step).toBe(3);
  });

  it("a resumable exception at a later step returns its cause and that step", async () => {
    const evicted = new Error("evicted");
    const { outcome } = await onBoth((kind) => {
      const host = hostOf(kind, [write(0), write(1), evicted]);
      host.ports.store.isResumable = (err) => err === evicted;
      return { host };
    });
    expect(outcome).toMatchObject({ kind: "failed", cause: evicted, state: { step: 2 } });
  });

  it("a close-out an earlier, refused finish ran does not stand in for the ending step's", async () => {
    const modes: Record<Kind, string[]> = { durable: [], "non-durable": [] };
    await onBoth((kind) => {
      const host = hostOf(kind, [write(0), calling("", tool("f", "finish", { summary: "done" })), write(1), new Error("provider down")]);
      const closeOut: CloseOutPort = async (_ctx, mode) => { modes[kind].push(mode); };
      const holds = ["Epic #1 is open.", null];
      return { host, input: { surface: { closeOut, finish: { openWork: async () => holds.shift() ?? null } } } };
    });
    expect(modes.durable.at(-1)).toBe("settled");
    expect(modes["non-durable"]).toEqual(modes.durable);
  });
});

describe("regression: steering, stopping and pausing", () => {
  it("a steer is drained before the next request, a stop word ends the run", async () => {
    for (const [text, kind] of [["Use tabs, please", "finished"], ["stop", "failed"]] as const) {
      const { outcome } = await onBoth((store) => {
        const drained: number[] = [];
        const steering = { drain: ({ step }: { step: number }) => { drained.push(step); return step === 1 && drained.filter((s) => s === 1).length === 1 ? [text] : []; } };
        return { host: hostOf(store, [write(0), write(1), DONE], { steering } as unknown as Partial<RunPorts>) };
      });
      expect(outcome.kind).toBe(kind);
    }
  });

  it.each(["mid-step", "mid-batch", "during the request"])("a Stop %s settles cancelled at the same step", async (when) => {
    const { outcome } = await onBoth((kind) => {
      const controller = new AbortController();
      const host = hostOf(kind, [write(0), write(1), write(2), DONE]);
      const complete = host.ports.model.complete;
      let ran = 0;
      host.ports.platform = { ...host.ports.platform!, execute: async () => { if (++ran === (when === "mid-batch" ? 3 : when === "mid-step" ? 4 : -1)) controller.abort(); return { data: { ok: true } }; } };
      if (when === "during the request") host.ports.model = { ...host.ports.model, complete: async (...args) => { const reply = await complete(...args); if (host.requests.length === 2) controller.abort(); return reply; } };
      return { host, input: { signal: controller.signal } };
    });
    expect(outcome).toMatchObject({ kind: "failed", reason: "cancelled" });
  });

  it("an approval parks at its step, and the host's resume from the returned state goes on the same way", async () => {
    const gates: PolicyGate[] = [{ id: "ask-first", tool: "exec", effect: "require-approval", reason: "needs a person" }];
    const policy = { ...TEST_POLICY, approvalGates: gates };
    const run = calling("", tool("x1", "exec"));
    const setup = (kind: Kind) => {
      const answers = [{ kind: "paused" as const, approvalId: "a1" }];
      return { host: hostOf(kind, [write(0), run, run, DONE], { human: { ask: async () => ({ kind: "paused" }), approve: async () => answers.shift() ?? { kind: "answered", answer: "", approved: true } } }), input: { policy } };
    };
    const { stepped, single, outcome, steppedOutcome } = await onBoth(setup);
    expect(outcome).toMatchObject({ kind: "paused", approvalId: "a1" });
    const ends = [];
    for (const [host, parked] of [[stepped, steppedOutcome], [single, outcome]] as const) {
      ends.push(await open({ host, input: { policy, resume: JSON.parse(JSON.stringify(parked.state)) as RunState } }));
    }
    expect(ends[1]!.kind).toBe("finished");
    expect(endingOf(ends[1]!)).toEqual(endingOf(ends[0]!));
    expect(single.requests).toEqual(stepped.requests);
  });

  it("a run paused after a failed request holds nothing on a shared ledger while it waits", async () => {
    for (const kind of ["durable", "non-durable"] as const) {
      const pause = createPauseGate();
      let held = 0;
      const spend = { ...localSpendMeter(), reserve: () => { held += 1; return { ok: true as const }; }, release: () => { held = 0; } };
      const host = hostOf(kind, [providerDown(), DONE], { spend });
      const complete = host.ports.model.complete;
      host.ports.model = { ...host.ports.model, complete: (...args) => { if (host.requests.length === 0) pause.pause(); return complete(...args); } };
      const run = open({ host, input: { pause, policy: { ...TEST_POLICY, budgets: { usd: 1 } } } });
      await vi.waitFor(() => expect(host.requests).toHaveLength(1));
      await vi.waitFor(() => expect(held).toBe(0));
      expect(host.requests).toHaveLength(1);
      pause.resume();
      expect((await run).kind).toBe("finished");
      expect(host.requests).toHaveLength(2);
    }
  });
});

describe("regression: the caller's maxSteps", () => {
  it.each([0, 1, 2, 3])("maxSteps %i yields after that many steps, and a resume finishes the run", async (maxSteps) => {
    const { single, stepped, outcome, steppedOutcome } = await onBoth((kind) => ({ host: hostOf(kind, [write(0), write(1), write(2), DONE]), input: { maxSteps } }));
    expect(outcome).toMatchObject({ kind: "yielded", state: { step: maxSteps } });
    const ended = await open({ host: single, input: { resume: outcome.state } });
    const steppedEnd = await open({ host: stepped, input: { resume: steppedOutcome.state } });
    expect(ended).toMatchObject({ kind: "finished", state: { step: steppedEnd.state.step } });
    expect(single.requests).toEqual(stepped.requests);
  });

  it("a reply cut short on the last allowed step is still continued by the resume", async () => {
    const cut: ModelCompletion = { content: "Half of", interrupted: "truncated", finishReason: "length" };
    const { single, outcome } = await onBoth((kind) => ({ host: hostOf(kind, [write(0), cut, DONE]), input: { maxSteps: 2 } }));
    expect(outcome).toMatchObject({ kind: "yielded", state: { step: 2, continuation: { retries: 1 } } });
    expect(single.events.filter((e) => e.kind === "run.retry")).toHaveLength(1);
    expect(outcome.state.messages.at(-1)).toMatchObject({ content: TRUNCATED_CONTINUE_DIRECTIVE });
    expect((await open({ host: single, input: { resume: outcome.state } })).kind).toBe("finished");
  });
});
