/**
 * regression: an in-process host's next tick sees exactly what a durable resume of the same checkpoint sees. The host prepares
 * ONCE and continues the live state, keeping its per-run caches (the guards session is built once per invocation); everything
 * those caches hold is in the checkpoint (`state.guards`: the question verdict, the turn's post-edit verdicts, a shown steer), so a
 * JSON resume rebuilds the same answer. A finish refusal and a question's answer-due turn that cross a tick boundary take the same
 * path and end the same way in-process and after a JSON resume.
 */
import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { openRun, type ModelCompletion, type ModelRequest, type RunEvent, type RunOutcome, type RunPorts, type RunTask } from "../../src/index.js";
import { beginTick, prepareAgent, type RunAgentInput } from "../../src/runAgent.js";
import { sessions } from "../../src/policy/guards/session.js";
import { RunGuards } from "../../src/policy/guards/runGuards.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const call = (id: string, name: string, args: Record<string, unknown>): ModelCompletion => ({ content: "", toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

function harness(script: ModelCompletion[], requests: unknown[], events: RunEvent[]): RunPorts {
  let n = 0;
  return {
    model: {
      complete: async (request: ModelRequest) => {
        requests.push(structuredClone({ messages: request.messages, tools: (request.tools ?? []).map((t) => t.function.name) }));
        return script[n++] ?? { content: "Done." };
      },
    },
    // A closed platform runs every call it is given, `finish` included; the real finish tool (its `finish` control, so the
    // kernel's finish gates judge it) is the surface's extension here.
    extensions: {
      schemas: () => schemas(["finish"]),
      handles: (name) => name === "finish",
      dispatch: async (_name, args) => ({ data: { ok: true }, control: { kind: "finish", summary: String(args.summary ?? "") } }),
    },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: (e) => { events.push(e); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform: {
      closed: true,
      verbatimText: true,
      schemas: () => schemas(["read_file", "write_file"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async () => ({ data: { ok: true } }),
    },
  };
}

/** The run in-process: one invocation that prepares once and takes every tick on the live state. */
async function inlineHost(task: RunTask, script: ModelCompletion[]) {
  const host = { requests: [] as unknown[], events: [] as RunEvent[] };
  const outcome = await openRun({ task, policy: TEST_POLICY, ports: harness(script, host.requests, host.events) });
  return { ...host, outcome };
}

/** The run durably: one tick per invocation, a JSON round-trip of the checkpoint between (one checkpoint per invocation). */
async function durableHost(task: RunTask, script: ModelCompletion[]) {
  const host = { requests: [] as unknown[], events: [] as RunEvent[] };
  const ports = harness(script, host.requests, host.events);
  let outcome: RunOutcome = await openRun({ task, policy: TEST_POLICY, ports, maxSteps: 1 });
  const checkpoints = [JSON.parse(JSON.stringify(outcome.state)) as RunOutcome["state"]];
  for (let ticks = 0; outcome.kind === "yielded" && ticks < 20; ticks += 1) {
    outcome = await openRun({ task, policy: TEST_POLICY, ports, resume: checkpoints.at(-1)!, maxSteps: 1 });
    checkpoints.push(JSON.parse(JSON.stringify(outcome.state)) as RunOutcome["state"]);
  }
  return { ...host, outcome, checkpoints };
}

/** The same run in-process and durably. */
async function bothHosts(task: RunTask, script: () => ModelCompletion[]) {
  return { inline: await inlineHost(task, script()), durable: await durableHost(task, script()) };
}

/** Count the guards sessions built (one `sessions.set` per build) while `run` runs. */
async function countBuilds(run: () => Promise<unknown>): Promise<number> {
  const original = sessions.set;
  let builds = 0;
  sessions.set = ((key: object, value: RunGuards) => { builds += 1; return original.call(sessions, key, value); }) as typeof sessions.set;
  try {
    await run();
  } finally {
    delete (sessions as { set?: unknown }).set;
  }
  return builds;
}

describe("beginTick on the live state an invocation prepared once", () => {
  it("regression: keeps the guards session (everything it holds is checkpointed) and the state's own fields", () => {
    const input: RunAgentInput = { task: TEST_TASK, policy: TEST_POLICY, ports: harness([], [], []) };
    const prepared = prepareAgent(input);
    const live = prepared.state;
    live.writtenPaths = ["docs/x.md"];
    const session = new RunGuards({}, live.guards);
    sessions.set(live, session);

    beginTick(prepared);
    expect(prepared.state).toBe(live);
    expect(live.writtenPaths).toEqual(["docs/x.md"]);
    expect(sessions.get(live)).toBe(session);
  });
});

describe("regression: the guards session is built once per in-process invocation", () => {
  it("a multi-tick in-process run builds ONE session; a durable host builds one per invocation", async () => {
    // Four writes, then the answer: five steps, so the run crosses four tick boundaries.
    const script = () => [
      ...["a", "b", "c", "d"].map((name) => call(`w${name}`, "write_file", { path: `src/${name}.ts`, content: `export const ${name} = 1;` })),
      { content: "Implemented src/a.ts through src/d.ts." },
    ];
    let inline: Awaited<ReturnType<typeof inlineHost>> | undefined;
    const inlineBuilds = await countBuilds(async () => { inline = await inlineHost(TEST_TASK, script()); });
    expect(inline!.outcome.kind).toBe("finished");
    expect(inline!.outcome.state.step).toBeGreaterThanOrEqual(3);
    expect(inlineBuilds).toBe(1);

    let durable: Awaited<ReturnType<typeof durableHost>> | undefined;
    const durableBuilds = await countBuilds(async () => { durable = await durableHost(TEST_TASK, script()); });
    expect(durable!.outcome.kind).toBe("finished");
    // One checkpoint per invocation: every invocation rebuilt its session from its checkpoint.
    expect(durable!.checkpoints.length).toBeGreaterThanOrEqual(3);
    expect(durableBuilds).toBe(durable!.checkpoints.length);
  });
});

describe("regression: memory-only guards state survives a JSON resume", () => {
  it("the question verdict and what endTurn reads of the turn's post-edit checks are in the snapshot and rebuild the same session", () => {
    const turnEdits = { count: 2, errors: [{ path: "src/a.ts", line: 1, message: "Unexpected token" }] };
    const resumed = new RunGuards({}, JSON.parse(JSON.stringify({ question: true, turnEdits })));
    expect(resumed.snapshot()).toEqual({ question: true, turnEdits });
    // A session decided NOT a question keeps an empty snapshot (nothing new persisted).
    expect(new RunGuards({}, undefined, {}, false).snapshot()).toEqual({});
    expect(new RunGuards({}, undefined, {}, true).snapshot()).toEqual({ question: true });
  });

  it("a checkpoint that saved the whole post-edit verdicts (an array) resumes as the same count and errors", () => {
    const error = { path: "src/a.ts", line: 1, message: "Unexpected token" };
    const saved = [{ ok: false, checked: ["src/a.ts"], skipped: [], errors: [error] }, { ok: true, checked: ["src/b.ts"], skipped: [], errors: [] }];
    const resumed = new RunGuards({}, JSON.parse(JSON.stringify({ turnEdits: saved })));
    expect(resumed.snapshot()).toEqual({ turnEdits: { count: 2, errors: [error] } });
  });

  it("the checkpoint carries guards.question, and both hosts take the answer-due turn on the same request", async () => {
    const task: RunTask = { prompt: "How does the handler validate its input?", dispatch: { source: "chat" } };
    const script = () => [
      ...Array.from({ length: 8 }, (_, i) => call(`r${i}`, "read_file", { path: `src/f${i}.ts` })),
      { content: "It validates with the schema." },
    ];
    const { inline, durable } = await bothHosts(task, script);
    // The verdict was decided once and checkpointed: every resume reads it, never re-classifies it.
    expect(durable.checkpoints[0]!.guards.question).toBe(true);
    expect(durable.requests).toEqual(inline.requests);
    expect(durable.outcome.kind).toBe(inline.outcome.kind);
    expect(durable.outcome.state.guards).toEqual(inline.outcome.state.guards);
  });
});

describe("regression: a finish refusal crossing a tick boundary", () => {
  /**
   * A docs-only change refused at finish (the no-deliverable gate: a code-bound run with no code written), then a source
   * change and a finish that passes, one step per tick. The refusal is the finish TOOL's: the kernel answers the call with the
   * gate's block (no `finish.blocked` event, which only the prose path emits) and marks `finishBlockedOnce`.
   */
  const script = (): ModelCompletion[] => [
    call("w1", "write_file", { path: "docs/x.md", content: "notes" }),
    call("f1", "finish", { summary: "done" }),
    call("w2", "write_file", { path: "src/a.ts", content: "export const a = 1;" }),
    call("f2", "finish", { summary: "Implemented src/a.ts." }),
    { content: "Implemented src/a.ts." },
  ];
  const REFUSAL = "you have not committed any code changes for this task";
  const ending = (outcome: RunOutcome) => ({ kind: outcome.kind, step: outcome.state.step, output: outcome.kind === "finished" ? outcome.output : undefined, finish: outcome.state.finish, guards: outcome.state.guards });

  it("takes the same path and ends the same way in-process and after a JSON resume every tick", async () => {
    const { inline, durable } = await bothHosts(TEST_TASK, script);
    // The first finish WAS refused in-process: the gate's block answered the call, and the run went on to finish on the second.
    expect(inline.outcome.state.finish.noDeliverableBlocked).toBe(true);
    expect(inline.outcome.state.finish.finishBlockedOnce).toBe(true);
    expect(JSON.stringify(inline.requests)).toContain(REFUSAL);
    expect(ending(inline.outcome)).toMatchObject({ kind: "finished", output: "Implemented src/a.ts." });
    // The refusal was checkpointed between ticks, so the durable host took the same path to the same end.
    expect(durable.checkpoints.some((checkpoint) => checkpoint.finish.noDeliverableBlocked)).toBe(true);
    expect(ending(durable.outcome)).toEqual(ending(inline.outcome));
    expect(durable.requests).toEqual(inline.requests);
  });
});
