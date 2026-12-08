/**
 * The world over REAL workforce event logs: events are stamped with their workforce and session where they are emitted
 * (agent-workforce's log), a store scoped to one workforce ignores another's, and a recovered checkpoint — which puts its
 * history back into the log without a notice — shows up in the world once Accept starts the workforce.
 */
import { IDBFactory as FakeIDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import type { EnvironmentToolPort } from "@builderforce/agent-env";
import { createEventLog, type WorkforceEvent } from "@builderforce/agent-workforce";
import { startBrowserWorkforce, type BrowserWorkforceHost } from "@builderforce/agent-workforce/browser";
import { createWorldStore, initialWorld, type WorldEventSource } from "./state.js";

const ORG = {
  name: "growth",
  autonomy: "supervised" as const,
  budget: {},
  departments: [],
  agents: [{ id: "executive", role: "supervisor", tools: [], triggers: [], lead: false, executive: true }],
};

/** Several logs seen as one merged stream, the way a relay carrying more than one workforce delivers them. */
function merged(...logs: Array<ReturnType<typeof createEventLog>>): WorldEventSource {
  return {
    history: () => logs.flatMap((log) => [...log.history()]),
    subscribe(listener) {
      const offs = logs.map((log) => log.subscribe(listener));
      return () => offs.forEach((off) => off());
    },
  };
}

describe("event scoping, wired", () => {
  it("regression: the log stamps every event with its workforce and session", () => {
    const log = createEventLog({ scope: { workforceId: "wf-1", sessionId: "s-1" } });
    const event = log.emit({ type: "workforce.started", name: "growth", autonomy: "supervised", agents: [] });
    expect(event).toMatchObject({ workforceId: "wf-1", sessionId: "s-1", seq: 1 });
    expect(log.history()[0]).toMatchObject({ workforceId: "wf-1", sessionId: "s-1" });
    expect(createEventLog().emit({ type: "workforce.stopped", reason: "x" })).not.toHaveProperty("workforceId");
  });

  it("regression: a foreign workforce's event is ignored when the host passes its scope, and each stream keeps its own seq", () => {
    const mine = createEventLog({ scope: { workforceId: "wf-1", sessionId: "s-1" } });
    const theirs = createEventLog({ scope: { workforceId: "wf-2", sessionId: "s-1" } });
    const store = createWorldStore(merged(mine, theirs), ORG, { workforceId: "wf-1", sessionId: "s-1" });
    theirs.emit({ type: "workforce.started", name: "intruder", autonomy: "autonomous", agents: [] });
    theirs.emit({ type: "task.assigned", agentId: "executive", runId: "r", task: "Theirs", by: "host" });
    expect(store.get().name).toBe("growth");
    expect(store.get().agents[0]).toMatchObject({ state: "idle" });
    mine.emit({ type: "workforce.started", name: "growth", autonomy: "supervised", agents: ["executive"] });
    mine.emit({ type: "task.assigned", agentId: "executive", runId: "r1", task: "Mine", by: "host" });
    expect(store.get()).toMatchObject({ running: true, streams: { "wf-1": 2 } });
    expect(store.get().agents[0]).toMatchObject({ state: "thinking", task: "Mine" });
  });

  it("regression: an earlier session's event is ignored, a later seq of the same stream is not", () => {
    const old = createEventLog({ scope: { workforceId: "wf-1", sessionId: "s-0" } });
    const now = createEventLog({ scope: { workforceId: "wf-1", sessionId: "s-1" } });
    const store = createWorldStore(merged(old, now), ORG, { workforceId: "wf-1", sessionId: "s-1" });
    old.emit({ type: "task.assigned", agentId: "executive", runId: "r0", task: "Last session", by: "host" });
    expect(store.get().agents[0]).toMatchObject({ state: "idle" });
    now.emit({ type: "task.assigned", agentId: "executive", runId: "r1", task: "This session", by: "host" });
    expect(store.get().agents[0]).toMatchObject({ task: "This session" });
  });
});

describe("a recovered checkpoint reaches the world", () => {
  it("regression: a restore that notifies no one is folded in when the next event shows a gap in the numbering", () => {
    const prior = createEventLog({ scope: { workforceId: "wf-1" } });
    prior.emit({ type: "workforce.started", name: "growth", autonomy: "supervised", agents: ["executive"] });
    prior.emit({ type: "task.assigned", agentId: "executive", runId: "r1", task: "Before the reload", by: "host" });
    prior.emit({ type: "run.settled", agentId: "executive", runId: "r1", outcome: "finished", output: "done" });
    prior.emit({ type: "workforce.stopped", reason: "stopped" });

    const log = createEventLog({ scope: { workforceId: "wf-1" } });
    // A source with no `onRestore` (a remote relay's): the restore tells no one, so the gap in the numbering is the only cue.
    const store = createWorldStore({ history: () => log.history(), subscribe: (listener) => log.subscribe(listener) }, ORG, { workforceId: "wf-1" });
    log.restore(prior.history() as readonly WorkforceEvent[]);
    expect(store.get().seq).toBe(0);
    log.emit({ type: "runtime.recovered", runs: 1, redispatched: [] });
    expect(store.get()).toMatchObject({ running: true, seq: 5 });
    expect(store.get().feed.map((event) => event.type)).toEqual(["workforce.started", "task.assigned", "run.settled", "workforce.stopped", "runtime.recovered"]);
    expect(store.get().agents[0]).toMatchObject({ runs: 1, output: "done" });
    expect(initialWorld(ORG).seq).toBe(0);
  });

  it("regression: a source that announces its restore is folded in at once, with no later event needed", () => {
    const prior = createEventLog({ scope: { workforceId: "wf-1" } });
    prior.emit({ type: "workforce.started", name: "growth", autonomy: "supervised", agents: ["executive"] });
    prior.emit({ type: "workforce.stopped", reason: "stopped" });
    const log = createEventLog({ scope: { workforceId: "wf-1" } });
    const store = createWorldStore(log, ORG, { workforceId: "wf-1" });
    log.restore(prior.history() as readonly WorkforceEvent[]);
    expect(store.get().seq).toBe(2);
    expect(store.get().feed.map((event) => event.type)).toEqual(["workforce.started", "workforce.stopped"]);
  });

  const MANIFEST = {
    name: "growth",
    resources: { brain: { type: "ai", models: ["acme/model"] } },
    agents: { executive: { role: "supervisor", tools: [] } },
    capabilities: { workforce: { executive: "executive", objectives: { leads: { description: "Find leads" } } } },
  };
  const refusingPort = { call: async (tool: string) => ({ ok: false, refusal: { code: "tool-not-allowed", tool, detail: "none" } }) } as unknown as EnvironmentToolPort;
  const answer = { model: "acme/model", choices: [{ message: { content: "Done." } }], usage: { prompt_tokens: 10, completion_tokens: 5 } };

  function host(factory: IDBFactory, overrides: Partial<BrowserWorkforceHost> = {}): BrowserWorkforceHost {
    return {
      manifest: MANIFEST,
      relay: {
        async *forwardAi() {
          yield new TextEncoder().encode(JSON.stringify(answer));
        },
      },
      environment: "preview",
      applicationId: "app-1",
      environmentPort: () => refusingPort,
      readText: () => undefined,
      durable: true,
      indexedDB: factory,
      report: vi.fn(),
      ...overrides,
    };
  }

  it("regression: Accept on a durable workforce shows the restored history", async () => {
    const factory = new FakeIDBFactory() as unknown as IDBFactory;
    // An earlier launch worked, then stopped: its checkpoint is in IndexedDB.
    const first = await startBrowserWorkforce(host(factory));
    if (!first.ok) throw new Error("did not start");
    first.workforce.assign("executive", "Before the reload.", "agent");
    await first.workforce.idle();
    await first.workforce.stop("closed");

    // The next launch waits for Accept; the world is mounted before the workforce starts.
    const second = await startBrowserWorkforce(host(factory, { awaitGrantAcceptance: true }));
    if (!second.ok || !second.grants) throw new Error("no gate");
    const store = createWorldStore(second.workforce.events, second.org, second.workforce.scope);
    expect(store.get().running).toBe(false);
    second.grants.accept();
    expect(await second.grants.activated()).toBe(true);
    expect(store.get().running).toBe(true);
    expect(store.get().feed.length).toBeGreaterThan(0);
    expect(store.get().feed.some((event) => event.type === "task.assigned")).toBe(true);
    expect(store.get().agents.find((agent) => agent.id === "executive")?.runs).toBeGreaterThanOrEqual(1);
  });
});
