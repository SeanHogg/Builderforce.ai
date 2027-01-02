/** A session's agents run with no tab open, by the real kernel, against an API that answers from memory. */
import { describe, expect, it, vi } from "vitest";
import type { FetchJson } from "../fetchJson.js";
import { RUNTIME_STOPPED } from "./contract.js";
import { runHeadlessSessionAgents } from "./headlessSessionAgents.js";

const OBJECT = "11111111-1111-4111-8111-111111111111";
const CANVAS = "/api/workforce/canvas-tool";
const GATEWAY = "/llm/v1/chat/completions";
const agent = (agentRef: string, patch = {}) => ({ agentRef, name: agentRef, instructions: "Write the plan", ...patch });
const says = (content: string) => ({ model: "served-1", choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }] });
const edits = { model: "served-1", choices: [{ message: { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "canvas_objects_update", arguments: JSON.stringify({ objectId: OBJECT, fields: { title: "Plan" } }) } }] }, finish_reason: "tool_calls" }] };

type Sent = { method: string; path: string; body: any };

/** The session-agent API. `model` answers each gateway call in turn, the last one for good. */
function fakeApi(agents: unknown[], model: unknown[] = [edits, says("The plan is written.")]) {
  const sent: Sent[] = [];
  const runs = new Map<number, { agentRef: string; status: string; error: string | null }>();
  const fetchJson: FetchJson = async (path, init = {}) => {
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    sent.push({ method: init.method ?? "GET", path, body });
    const ok = (answer: unknown) => ({ status: 200, body: answer });
    if (path === GATEWAY) return ok(model.length > 1 ? model.shift() : model[0]);
    if (path === CANVAS) return ok({ ok: true, result: {} });
    if (path.endsWith("/agents")) return ok({ agents });
    if (path.endsWith("/agent-runs")) {
      if (body.agentRef === "busy") return { status: 409, body: { error: "It is already working.", code: "already_running" } };
      const runId = runs.size + 1;
      runs.set(runId, { agentRef: body.agentRef, status: "running", error: null });
      return ok({ brief: {
        runId, sessionId: "s1", projectId: 3, agent: { name: body.agentRef }, model: "worker-1", tools: ["canvas.objects.update"],
        canvasTool: { path: CANVAS, agent: { id: body.agentRef, name: body.agentRef, runId } }, prompt: "Write the plan.",
      } });
    }
    const run = runs.get(Number(/agent-runs\/(\d+)/.exec(path)![1]))!;
    if (path.endsWith("/events")) return ok({ status: run.status, accepted: true, controls: [] });
    if (path.endsWith("/finish")) Object.assign(run, { status: body.outcome, error: body.error ?? null });
    return ok({ run });
  };
  const to = (suffix: string) => sent.filter(({ path }) => path.endsWith(suffix));
  return { fetchJson, to, sent };
}

const run = (api: ReturnType<typeof fakeApi>, patch = {}) =>
  runHeadlessSessionAgents({ sessionId: "s1", runtimeId: "container:r1", fetchJson: api.fetchJson, completionsPath: GATEWAY, workMs: 60_000, onFault: vi.fn(), ...patch });

describe("runHeadlessSessionAgents", () => {
  it("starts each assigned agent through the API, calls the canvas as that run, and finishes and checks it", async () => {
    const api = fakeApi([agent("manifest:content"), agent("idle", { instructions: " " })]);
    expect(await run(api)).toEqual({ ran: 1, failures: [] });
    expect(api.to("/agent-runs").map(({ body }) => body)).toEqual([{ agentRef: "manifest:content", runtime: { id: "container:r1" } }]);
    expect(api.to(CANVAS)[0]!.body).toMatchObject({ sessionId: "s1", tool: "canvas.objects.update", agent: { id: "manifest:content", runId: 1 } });
    expect(api.to(GATEWAY)[0]!.body).toMatchObject({ model: "worker-1" });
    expect(api.to("/finish")[0]!.body).toEqual({ outcome: "succeeded", summary: "The plan is written.", models: ["served-1"] });
    expect(api.to("/review")).toHaveLength(1);
  });

  it("names an agent the API refused to start, with the API's reason, and runs the others", async () => {
    const api = fakeApi([agent("busy", { name: "Scout" }), agent("b")], [says("Done.")]);
    expect(await run(api)).toEqual({ ran: 1, failures: ["Scout: It is already working."] });
  });

  it("regression: an agent the API does not start on a schedule is reported as skipped, not failed or dropped", async () => {
    const api = fakeApi([agent("held", { name: "Scout" }), agent("b")], [says("Done.")]);
    const fetchJson: FetchJson = async (path, init) => (path.endsWith("/agent-runs") && String(init?.body).includes("held")
      ? { status: 409, body: { error: "last changed by someone who may not run agents here", code: "author_may_not_run" } }
      : api.fetchJson(path, init));
    expect(await run(api, { fetchJson })).toEqual({ ran: 1, failures: [], skipped: ["Scout: last changed by someone who may not run agents here"] });
  });

  it("regression: reporting, finishing and checking a run can be given up", async () => {
    const api = fakeApi([agent("a")], [says("Done.")]);
    const signals = new Map<string, unknown>();
    const fetchJson: FetchJson = (path, init) => {
      signals.set(path.split("/").at(-1)!, init?.signal);
      return api.fetchJson(path, init);
    };
    await run(api, { fetchJson });
    for (const call of ["events", "finish", "review"]) expect(signals.get(call)).toBeInstanceOf(AbortSignal);
  });

  it("stops an agent when its time is up, and finishes its run as one whose app was stopped", async () => {
    const api = fakeApi([agent("slow")]);
    const fetchJson: FetchJson = (path, init) => (path !== GATEWAY ? api.fetchJson(path, init) : new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    }));
    expect(await run(api, { fetchJson, workMs: 50 })).toEqual({ ran: 0, failures: [`slow: ${RUNTIME_STOPPED}`] });
  });

  it("starts nothing when nobody is assigned, and refuses to start agents it has no time for", async () => {
    const nobody = fakeApi([]);
    expect(await run(nobody, { workMs: -1 })).toEqual({ ran: 0, failures: [] });
    const late = fakeApi([agent("a")]);
    await expect(run(late, { workMs: 0 })).rejects.toThrow(/no time left/);
    expect(late.to("/agent-runs")).toEqual([]);
  });

  it("rejects when the agents cannot be read", async () => {
    await expect(run(fakeApi([]), { fetchJson: async () => ({ status: 403, body: { error: "no" } }) })).rejects.toThrow(/403/);
  });
});
