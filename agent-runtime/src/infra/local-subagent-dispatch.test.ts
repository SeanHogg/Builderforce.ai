import { afterEach, describe, expect, it, vi } from "vitest";
import * as subagentSpawn from "../agents/subagent-spawn.js";
import type { ILocalResultBroker } from "../builderforce/ports.js";

const engine = vi.hoisted(() => ({
  createTask: vi.fn(),
  updateTaskStatus: vi.fn(async () => undefined),
  setTaskOutput: vi.fn(async () => undefined),
  setTaskError: vi.fn(async () => undefined),
}));
const brokerState = vi.hoisted(() => ({ impl: undefined as undefined | (() => Promise<string>) }));

vi.mock("../transport/task-engine.js", () => ({ globalTaskEngine: engine }));
vi.mock("./local-result-broker.js", () => ({
  awaitLocalSubagentResult: vi.fn(async () => (brokerState.impl ? brokerState.impl() : "")),
}));

import { LocalTransportAdapter } from "../transport/local-adapter.js";
import { LocalAgentTransport } from "./local-agent-transport.js";
import { dispatchLocalSubagent } from "./local-subagent-dispatch.js";

afterEach(() => {
  vi.restoreAllMocks();
  brokerState.impl = undefined;
  for (const fn of Object.values(engine)) {
    fn.mockClear();
  }
});

const accepted = { status: "accepted", runId: "run-1", childSessionKey: "sess-1" } as const;

describe("dispatchLocalSubagent", () => {
  it("maps an accepted spawn + resolved await to completed", async () => {
    vi.spyOn(subagentSpawn, "spawnSubagentDirect").mockResolvedValue({ ...accepted });
    const broker: ILocalResultBroker = { awaitResult: vi.fn(async () => "out") };
    const out = await dispatchLocalSubagent({ params: { task: "t" }, ctx: {}, broker });
    expect(out).toEqual({ status: "completed", output: "out", childSessionKey: "sess-1" });
  });

  it("maps a refused spawn to failed with the spawn error", async () => {
    vi.spyOn(subagentSpawn, "spawnSubagentDirect").mockResolvedValue({
      status: "forbidden",
      error: "nope",
    });
    const out = await dispatchLocalSubagent({ params: { task: "t" }, ctx: {} });
    expect(out).toEqual({ status: "failed", error: "nope" });
  });

  it("maps an await timeout/throw to failed, never completed", async () => {
    vi.spyOn(subagentSpawn, "spawnSubagentDirect").mockResolvedValue({ ...accepted });
    const broker: ILocalResultBroker = {
      awaitResult: vi.fn(async () => {
        throw new Error("timed out");
      }),
    };
    const out = await dispatchLocalSubagent({ params: { task: "t" }, ctx: {}, broker });
    expect(out.status).toBe("failed");
  });
});

describe("regression: both local transports share one status mapping", () => {
  async function runAdapter(): Promise<void> {
    engine.createTask.mockResolvedValue({ id: "task-1" });
    const adapter = new LocalTransportAdapter({});
    await adapter.submitTask({ input: "do it", description: "d" } as never);
    await new Promise((r) => setTimeout(r, 0));
  }

  it("completed: transport accepted + adapter completed", async () => {
    vi.spyOn(subagentSpawn, "spawnSubagentDirect").mockResolvedValue({ ...accepted });
    brokerState.impl = async () => "result";
    const broker: ILocalResultBroker = { awaitResult: vi.fn(async () => "result") };
    const t = new LocalAgentTransport({ getContext: () => ({}), localResultBroker: broker });
    const res = await t.dispatch({ target: "local:code-creator", input: "x" });
    expect(res.status).toBe("accepted");
    await runAdapter();
    expect(engine.setTaskOutput).toHaveBeenCalledWith("task-1", "result");
    expect(engine.updateTaskStatus).toHaveBeenCalledWith("task-1", "completed");
  });

  it("failed spawn: transport failed + adapter setTaskError with the same text", async () => {
    vi.spyOn(subagentSpawn, "spawnSubagentDirect").mockResolvedValue({
      status: "error",
      error: "spawn boom",
    });
    const broker: ILocalResultBroker = { awaitResult: vi.fn(async () => "") };
    const t = new LocalAgentTransport({ getContext: () => ({}), localResultBroker: broker });
    const res = await t.dispatch({ target: "local:code-creator", input: "x" });
    expect(res).toMatchObject({ status: "failed", error: "spawn boom" });
    await runAdapter();
    expect(engine.setTaskError).toHaveBeenCalledWith("task-1", "spawn boom");
  });

  it("timeout: transport failed + adapter setTaskError, neither completes", async () => {
    vi.spyOn(subagentSpawn, "spawnSubagentDirect").mockResolvedValue({ ...accepted });
    brokerState.impl = async () => {
      throw new Error("timed out");
    };
    const broker: ILocalResultBroker = {
      awaitResult: vi.fn(async () => {
        throw new Error("timed out");
      }),
    };
    const t = new LocalAgentTransport({ getContext: () => ({}), localResultBroker: broker });
    const res = await t.dispatch({ target: "local:code-creator", input: "x" });
    expect(res.status).toBe("failed");
    await runAdapter();
    expect(engine.setTaskError).toHaveBeenCalledTimes(1);
    expect(engine.updateTaskStatus).not.toHaveBeenCalledWith("task-1", "completed");
  });
});
