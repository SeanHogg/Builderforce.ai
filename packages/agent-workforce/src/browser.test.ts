/**
 * The browser host glue shared by the VS Code launcher and the web Studio: the relay is the only way to a model, a
 * launch without agents or without a model says so, and a workforce's state reads back as a bounded status.
 */
import { describe, expect, it, vi } from "vitest";
import type { EnvironmentToolPort } from "@builderforce/agent-env";
import { aiResourceOf, checkpointStore, relayCompletion, startBrowserWorkforce, type AiForwarder, type BrowserWorkforceHost } from "./browser.js";
import { workforceStatus } from "./status.js";

const MANIFEST = {
  name: "growth",
  resources: { db: { type: "postgres" }, brain: { type: "ai", models: ["acme/model"] } },
  agents: {
    executive: { role: "supervisor", instructions: "agents/executive.md", tools: [] },
    writer: { role: "writer", tools: [], triggers: [{ event: "opportunity.detected" }] },
  },
  capabilities: { workforce: { executive: "executive", objectives: { leads: { description: "Find leads" } }, budget: { usdPerDay: 2 } } },
};

const refusingPort = { call: async (tool: string) => ({ ok: false, refusal: { code: "tool-not-allowed", tool, detail: "none" } }) } as unknown as EnvironmentToolPort;

function relay(answer: unknown, split = 1) {
  const sent: Array<{ resourceId: string; models?: readonly string[]; body: Record<string, unknown> }> = [];
  const forwarder: AiForwarder = {
    async *forwardAi(request) {
      sent.push({ resourceId: request.resourceId, ...(request.models ? { models: request.models } : {}), body: JSON.parse(new TextDecoder().decode(request.body)) });
      const bytes = new TextEncoder().encode(JSON.stringify(answer));
      const size = Math.ceil(bytes.length / split);
      for (let at = 0; at < bytes.length; at += size) yield bytes.slice(at, at + size);
    },
  };
  return { forwarder, sent };
}

function host(overrides: Partial<BrowserWorkforceHost> = {}): BrowserWorkforceHost {
  const answer = { model: "acme/model", choices: [{ message: { content: "Read the objectives; nothing to hand off yet." } }], usage: { prompt_tokens: 10, completion_tokens: 5 } };
  return {
    manifest: MANIFEST,
    relay: relay(answer).forwarder,
    environment: "preview",
    applicationId: "app-1",
    environmentPort: () => refusingPort,
    readText: (path) => (path === "/agents/executive.md" ? "Lead the growth team." : undefined),
    durable: false,
    report: vi.fn(),
    ...overrides,
  };
}

describe("the browser workforce host", () => {
  it("finds the manifest's ai resource", () => {
    expect(aiResourceOf(MANIFEST)).toEqual({ resourceId: "brain", models: ["acme/model"] });
    expect(aiResourceOf({ resources: { db: { type: "postgres" } } })).toBeUndefined();
  });

  it("posts a body through the relay to the ai resource and reads an answer that arrives in pieces", async () => {
    const { forwarder, sent } = relay({ choices: [{ message: { content: "hello" } }] }, 4);
    const answer = await relayCompletion(forwarder, { resourceId: "brain", models: ["acme/model"] })({ messages: [] });
    expect(answer).toEqual({ choices: [{ message: { content: "hello" } }] });
    expect(sent).toEqual([{ resourceId: "brain", models: ["acme/model"], body: { messages: [] } }]);
  });

  it("keeps no checkpoint unless the state policy keeps checkpoints", () => {
    expect(checkpointStore({ durable: false, key: "k" })).toBeUndefined();
    expect(checkpointStore({ durable: true, key: "k", factory: undefined })).toBeUndefined();
  });

  it("says why it cannot launch: no agents, or no model to think with", async () => {
    expect(await startBrowserWorkforce(host({ manifest: { name: "site" } }))).toEqual({ ok: false, code: "no-agents" });
    expect(await startBrowserWorkforce(host({ relay: undefined }))).toMatchObject({ ok: false, code: "no-model" });
    expect(await startBrowserWorkforce(host({ manifest: { ...MANIFEST, resources: {} } }))).toMatchObject({ ok: false, code: "no-model" });
  });

  it("launches idle, runs an assignment through the relay with the agent's brief, and reports it as a status", async () => {
    const { forwarder, sent } = relay({ model: "acme/model", choices: [{ message: { content: "Done." } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
    const started = await startBrowserWorkforce(host({ relay: forwarder }));
    if (!started.ok) throw new Error("did not start");
    const { workforce, org } = started;
    expect(sent).toEqual([]);
    expect(workforceStatus(org, workforce)).toMatchObject({
      name: "growth",
      autonomy: "supervised",
      stopped: false,
      agents: [{ id: "executive", status: "idle", task: null }, { id: "writer", status: "idle" }],
      approvals: [],
      spend: { usd: 0, capUsd: 2 },
    });

    expect(workforce.assign("executive", "Summarise the objectives.", "agent")).toMatchObject({ ok: true });
    await workforce.idle();
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(sent[0]!.body)).toContain("Lead the growth team.");
    expect(workforceStatus(org, workforce).agents[0]).toMatchObject({ id: "executive", status: "finished", task: "Summarise the objectives." });
    expect(workforceStatus(org, workforce).assignments).toEqual([expect.objectContaining({ agentId: "executive", by: "agent", status: "finished" })]);

    await workforce.stop("done");
    expect(workforceStatus(org, workforce).stopped).toBe(true);
  });

  it("hears a run that failed", async () => {
    const broken: AiForwarder = {
      // eslint-disable-next-line require-yield -- a relay that fails before its first chunk
      async *forwardAi() {
        throw new Error("The model gateway answered 503.");
      },
    };
    const report = vi.fn();
    const started = await startBrowserWorkforce(host({ relay: broken, report }));
    if (!started.ok) throw new Error("did not start");
    started.workforce.assign("executive", "Try.", "agent");
    await started.workforce.idle();
    expect(report).toHaveBeenCalledWith("error", "agent:executive", expect.stringContaining("503"));
  });

  it("reads a recovered workforce as running, though its checkpoint ends with the last session's stop", async () => {
    const started = await startBrowserWorkforce(host());
    if (!started.ok) throw new Error("did not start");
    const event = (type: string, extra: Record<string, unknown> = {}) => ({ type, seq: 0, ts: 0, ...extra }) as never;
    const source = (types: string[]) => ({ ...started.workforce, events: { history: () => types.map((type) => event(type)) } });
    expect(workforceStatus(started.org, source(["workforce.started", "workforce.stopped"])).stopped).toBe(true);
    expect(workforceStatus(started.org, source(["workforce.started", "workforce.stopped", "runtime.recovered"])).stopped).toBe(false);
  });
});
