/**
 * The relay forwards the server's dispatch decision unchanged (pipeline-bench D4, SF2): the strict pin (`modelStrict`) and the
 * operator's `sampling` read off a `task.assign` frame reach the engine dispatch, and the engine dispatch reaches the run the on-prem
 * engine starts. Driven through the real `BuilderforceRelayService` with its I/O internals replaced (the seam the portal-relay
 * test uses); the on-prem engine is replaced by a recorder, as the run itself is not what is under test here.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EngineDispatch } from "./agent-engine.js";

const h = vi.hoisted(() => ({ runs: [] as Array<Record<string, unknown>> }));

vi.mock("../run/onPremEngine.js", () => ({
  OnPremAgentEngine: class {
    async run(input: Record<string, unknown>) {
      h.runs.push(input);
      return { ok: true, output: "done", cancelled: false, finished: true };
    }
  },
}));
vi.mock("../agents/assigned-capabilities.js", () => ({ buildAssignedCapabilityAppend: async () => "" }));
// A dispatch with no model is routed on this host's chain; the host's own config is not what is under test.
vi.mock("../agents/model-routing.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../agents/model-routing.js")>()),
  resolveRelayTaskModel: async () => "routed/default",
}));

import { BuilderforceRelayService } from "./builderforce-relay.js";

type Internals = {
  handleRelayMessage: (msg: Record<string, unknown>) => void;
  dispatchTaskFromRelay: (payload: EngineDispatch) => void;
  syncAssignmentContext: (reason: string) => Promise<void>;
  runV2Engine: (payload: EngineDispatch, prompt: string) => Promise<void>;
  outcomeScope: (taskId?: number) => Promise<unknown>;
  ensureTaskWorkspace: (taskId?: number, repo?: unknown) => Promise<string>;
  emitTaskChanges: (...args: unknown[]) => Promise<void>;
  reportExecutionState: (...args: unknown[]) => Promise<void>;
  toolAudit: { emit: (event: unknown) => void; flush: () => Promise<void> };
};

function relay(): Internals {
  const internals = new BuilderforceRelayService({ baseUrl: "https://bf.test", agentNodeId: "7", apiKey: "k" }) as unknown as Internals;
  internals.syncAssignmentContext = async () => undefined;
  internals.outcomeScope = async () => ({});
  internals.ensureTaskWorkspace = async () => "/work/ticket";
  internals.emitTaskChanges = async () => undefined;
  internals.reportExecutionState = async () => undefined;
  internals.toolAudit = { emit: () => undefined, flush: async () => undefined };
  return internals;
}

const DECIDED = { model: "tenant_model:warm", modelStrict: true as const, sampling: { temperature: 0.4, topP: 0.9 } };

beforeEach(() => {
  h.runs.length = 0;
});

describe("the relay forwards the server's dispatch decision", () => {
  it("regression: a task.assign frame's strict pin and sampling reach the engine dispatch", () => {
    const internals = relay();
    const dispatched: EngineDispatch[] = [];
    internals.dispatchTaskFromRelay = (payload) => void dispatched.push(payload);

    internals.handleRelayMessage({ type: "task.assign", task: { title: "Fix the handler" }, payload: JSON.stringify(DECIDED) });

    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]).toMatchObject({ model: "tenant_model:warm", modelStrict: true, sampling: { temperature: 0.4, topP: 0.9 } });
  });

  it("a frame with no decision dispatches neither", () => {
    const internals = relay();
    const dispatched: EngineDispatch[] = [];
    internals.dispatchTaskFromRelay = (payload) => void dispatched.push(payload);

    internals.handleRelayMessage({ type: "task.assign", task: { title: "Fix the handler" }, payload: JSON.stringify({ model: "seed/m" }) });

    expect(dispatched[0]).not.toHaveProperty("modelStrict");
    expect(dispatched[0]).not.toHaveProperty("sampling");
  });

  it("regression: the engine dispatch's strict pin and sampling reach the run the on-prem engine starts", async () => {
    await relay().runV2Engine({ sourceType: "task.assign", title: "Fix the handler", ...DECIDED }, "Fix the handler");

    expect(h.runs).toHaveLength(1);
    expect(h.runs[0]).toMatchObject({ model: "tenant_model:warm", modelStrict: true, sampling: { temperature: 0.4, topP: 0.9 } });
  });

  it("a dispatch with no decision starts a run with neither", async () => {
    await relay().runV2Engine({ sourceType: "task.assign", title: "Fix the handler", model: "seed/m" }, "Fix the handler");

    expect(h.runs[0]).not.toHaveProperty("modelStrict");
    expect(h.runs[0]).not.toHaveProperty("sampling");
    expect(h.runs[0]).not.toHaveProperty("directives");
  });

  // A tenant model on an unqualified Evermind head: the server dropped its ref and stamped its directives (DEFER-G033).
  const DROPPED = { sampling: { temperature: 0.4 }, directives: "Answer in French." };

  it("regression: a task.assign frame's directives reach the engine dispatch, with no model (DEFER-G033)", () => {
    const internals = relay();
    const dispatched: EngineDispatch[] = [];
    internals.dispatchTaskFromRelay = (payload) => void dispatched.push(payload);

    internals.handleRelayMessage({ type: "task.assign", task: { title: "Fix the handler" }, payload: JSON.stringify(DROPPED) });

    expect(dispatched[0]).toMatchObject(DROPPED);
    expect(dispatched[0]?.model).toBeUndefined();
  });

  it("regression: the engine dispatch's directives reach the run the on-prem engine starts (DEFER-G033)", async () => {
    await relay().runV2Engine({ sourceType: "task.assign", title: "Fix the handler", ...DROPPED }, "Fix the handler");

    // The host routes its own model (never the dropped head), softly, under the server's directives and sampling.
    expect(h.runs[0]).toMatchObject({ ...DROPPED, model: "routed/default" });
    expect(h.runs[0]).not.toHaveProperty("modelStrict");
  });
});
