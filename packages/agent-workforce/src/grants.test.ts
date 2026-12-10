/**
 * Grant review (AVR-16): what a workforce asks for is read from its manifest, and nothing runs until a person accepts.
 */
import { describe, expect, it, vi } from "vitest";
import type { EnvironmentToolPort } from "@builderforce/agent-env";
import { IDBFactory as FakeIDBFactory } from "fake-indexeddb";
import { checkpointKey, checkpointStore, startBrowserWorkforce, type BrowserWorkforceHost } from "./browser.js";
import { createGrantGate, GRANTS_DECLINED_MESSAGE, GRANTS_FAILED_MESSAGE, GRANTS_PENDING_MESSAGE, requestedGrants } from "./grants.js";
import { readWorkforce } from "./org.js";

const MANIFEST = {
  name: "growth",
  resources: { brain: { type: "ai", models: ["acme/model"] } },
  agents: {
    executive: { role: "supervisor", tools: ["intel.sources.read"], budget: { tokens: 20000, usd: 0.5, steps: 12 } },
    sales: { role: "sales", tools: ["external.crm.lead", "external.message.send"], budget: { usd: 0.25 } },
    writer: { role: "writer", tools: [] },
  },
  capabilities: {
    workforce: { autonomy: "supervised", executive: "executive", approvals: ["external.message.send"], budget: { usdPerDay: 2, usdPerMonth: 30 }, objectives: { leads: { description: "Find leads" } } },
    intelligence: { sources: { hn: { connector: "fixture" }, news: { connector: "hacker-news", enabled: false } } },
  },
};

const refusingPort = { call: async (tool: string) => ({ ok: false, refusal: { code: "tool-not-allowed", tool, detail: "none" } }) } as unknown as EnvironmentToolPort;

function host(overrides: Partial<BrowserWorkforceHost> = {}): BrowserWorkforceHost {
  const answer = { model: "acme/model", choices: [{ message: { content: "Done." } }], usage: { prompt_tokens: 10, completion_tokens: 5 } };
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
    durable: false,
    report: vi.fn(),
    ...overrides,
  };
}

describe("requestedGrants", () => {
  it("reads each agent's role, tools and budget, the autonomy, the external actions, the sources and the ceiling", () => {
    const grants = requestedGrants(MANIFEST);
    expect(grants).toMatchObject({ name: "growth", autonomy: "supervised", alwaysApprove: ["external.message.send"] });
    expect(grants.agents.map((agent) => [agent.id, agent.role, agent.budget])).toEqual([
      ["executive", "supervisor", { tokens: 20000, usd: 0.5, steps: 12 }],
      ["sales", "sales", { usd: 0.25 }],
      ["writer", "writer", {}],
    ]);
    expect(grants.agents[0]).toMatchObject({ executive: true, tools: ["intel.sources.read"], externalTools: [] });
    expect(grants.agents[1]!.externalTools).toEqual(["external.crm.lead", "external.message.send"]);
    expect(grants.externalActions).toEqual([
      { tool: "external.crm.lead", agents: ["sales"], simulated: true, effect: "approval" },
      { tool: "external.message.send", agents: ["sales"], simulated: true, effect: "approval" },
    ]);
    expect(grants.sources).toEqual([
      { id: "hn", connector: "fixture", enabled: true, fixture: true },
      { id: "news", connector: "hacker-news", enabled: false, fixture: false },
    ]);
    expect(grants.ceiling).toEqual({ usdPerDay: 2, usdPerMonth: 30, agentsUsd: 0.75, agentsTokens: 20000 });
  });

  it("answers the same from a manifest and from its organisation, and follows the autonomy mode", () => {
    const org = readWorkforce(MANIFEST);
    expect(requestedGrants(org)).toEqual(requestedGrants(MANIFEST));
    const advisory = requestedGrants({ ...MANIFEST, capabilities: { ...MANIFEST.capabilities, workforce: { autonomy: "advisory" } } });
    expect(advisory.externalActions.every((action) => action.effect === "blocked")).toBe(true);
    const autonomous = requestedGrants({ ...MANIFEST, capabilities: { ...MANIFEST.capabilities, workforce: { autonomy: "autonomous", approvals: ["external.message.send"] } } });
    expect(autonomous.externalActions.map((action) => [action.tool, action.effect])).toEqual([["external.crm.lead", "allowed"], ["external.message.send", "approval"]]);
  });
});

describe("createGrantGate", () => {
  it("activates once, on the first Accept, and a later Decline changes nothing", async () => {
    const activate = vi.fn();
    const gate = createGrantGate(requestedGrants(MANIFEST), activate);
    const heard: string[] = [];
    gate.subscribe((state) => heard.push(state));
    expect(gate.state()).toBe("pending");
    expect(gate.active()).toBe(false);
    gate.accept();
    gate.accept();
    gate.decline();
    expect(await gate.activated()).toBe(true);
    expect(activate).toHaveBeenCalledOnce();
    expect(gate.state()).toBe("accepted");
    expect(gate.active()).toBe(true);
    expect(heard).toEqual(["accepted"]);
  });

  it("regression: never activates after a Decline", async () => {
    const activate = vi.fn();
    const gate = createGrantGate(requestedGrants(MANIFEST), activate);
    gate.decline();
    gate.accept();
    expect(await gate.activated()).toBe(false);
    expect(activate).not.toHaveBeenCalled();
    expect(gate.state()).toBe("declined");
  });
});

describe("the start gate in startBrowserWorkforce", () => {
  it("regression: without the option the workforce starts at once, as before", async () => {
    const started = await startBrowserWorkforce(host());
    if (!started.ok) throw new Error("did not start");
    expect(started.grants).toBeUndefined();
    expect(started.workforce.events.history().map((event) => event.type)).toContain("workforce.started");
    expect(started.workforce.assign("executive", "Go.", "agent")).toMatchObject({ ok: true });
    await started.workforce.idle();
  });

  it("regression: waits for Accept: nothing is provisioned, and assign, kickoff and publish refuse", async () => {
    const started = await startBrowserWorkforce(host({ awaitGrantAcceptance: true }));
    if (!started.ok || !started.grants) throw new Error("no gate");
    const { workforce, grants } = started;
    expect(grants.grants.agents).toHaveLength(3);
    expect(workforce.events.history()).toEqual([]);
    expect(workforce.assign("executive", "Go.", "agent")).toEqual({ ok: false, error: GRANTS_PENDING_MESSAGE });
    expect(workforce.kickoff()).toEqual({ ok: false, error: GRANTS_PENDING_MESSAGE });
    expect(workforce.publish("opportunity.detected", "x")).toEqual({ ok: false, error: GRANTS_PENDING_MESSAGE });
    expect(workforce.assignments()).toEqual([]);
  });

  it("regression: starts, and accepts work, only after a person accepts", async () => {
    const started = await startBrowserWorkforce(host({ awaitGrantAcceptance: true }));
    if (!started.ok || !started.grants) throw new Error("no gate");
    const { workforce, grants } = started;
    grants.accept();
    expect(await grants.activated()).toBe(true);
    expect(workforce.events.history().map((event) => event.type)).toContain("workforce.started");
    expect(workforce.assign("executive", "Go.", "agent")).toMatchObject({ ok: true });
    await workforce.idle();
    expect(workforce.assignments()[0]).toMatchObject({ agentId: "executive", status: "finished" });
  });

  it("regression: Decline means nothing ever starts, and the refusal says why", async () => {
    const started = await startBrowserWorkforce(host({ awaitGrantAcceptance: true }));
    if (!started.ok || !started.grants) throw new Error("no gate");
    const { workforce, grants } = started;
    grants.decline();
    expect(await grants.activated()).toBe(false);
    expect(workforce.events.history()).toEqual([]);
    expect(workforce.assign("executive", "Go.", "agent")).toEqual({ ok: false, error: GRANTS_DECLINED_MESSAGE });
    expect(workforce.kickoff()).toEqual({ ok: false, error: GRANTS_DECLINED_MESSAGE });
  });

  it("regression: autostart still waits — a kickoff queued on the gate runs only after Accept", async () => {
    const started = await startBrowserWorkforce(host({ awaitGrantAcceptance: true }));
    if (!started.ok || !started.grants) throw new Error("no gate");
    const { workforce, grants } = started;
    const kicked = grants.activated().then((accepted) => (accepted ? workforce.kickoff() : undefined));
    await Promise.resolve();
    expect(workforce.assignments()).toEqual([]);
    grants.accept();
    expect(await kicked).toMatchObject({ ok: true });
    expect(workforce.assignments()[0]).toMatchObject({ agentId: "executive", by: "host" });
    await workforce.idle();
  });

  it("reports a start that fails after Accept, marks the gate failed, and refuses all work", async () => {
    const report = vi.fn();
    // A checkpoint store whose database cannot even be opened: the real start rejects after the person accepted.
    const broken = { open: () => { throw new Error("idb exploded"); } } as unknown as IDBFactory;
    const started = await startBrowserWorkforce(host({ awaitGrantAcceptance: true, report, durable: true, indexedDB: broken }));
    if (!started.ok || !started.grants) throw new Error("no gate");
    const heard: string[] = [];
    started.grants.subscribe((state) => heard.push(state));
    started.grants.accept();
    expect(await started.grants.activated()).toBe(false);
    expect(started.grants.state()).toBe("failed");
    expect(started.grants.active()).toBe(false);
    expect(heard).toEqual(["accepted", "failed"]);
    expect(report).toHaveBeenCalledWith("error", "agents", "idb exploded");
    expect(started.workforce.assign("executive", "Go.", "agent")).toEqual({ ok: false, error: GRANTS_FAILED_MESSAGE });
    expect(started.workforce.kickoff()).toEqual({ ok: false, error: GRANTS_FAILED_MESSAGE });
  });
});

describe("the durable checkpoint behind the gate", () => {
  /** One launch that did work and stopped: its checkpoint is saved in `factory`. */
  async function savedCheckpoint(factory: IDBFactory) {
    const first = await startBrowserWorkforce(host({ durable: true, indexedDB: factory }));
    if (!first.ok) throw new Error("did not start");
    first.workforce.assign("executive", "Before the reload.", "agent");
    await first.workforce.idle();
    await first.workforce.stop("closed");
    const store = checkpointStore({ durable: true, key: checkpointKey("growth", "preview"), factory });
    const saved = await store!.load();
    if (!saved || saved.events.length === 0) throw new Error("no checkpoint was saved");
    return { store: store!, saved };
  }

  it("regression: stopping before Accept leaves the durable checkpoint untouched", async () => {
    const factory = new FakeIDBFactory() as unknown as IDBFactory;
    const { store, saved } = await savedCheckpoint(factory);
    const second = await startBrowserWorkforce(host({ awaitGrantAcceptance: true, durable: true, indexedDB: factory }));
    if (!second.ok || !second.grants) throw new Error("no gate");
    await second.workforce.stop("The launch page closed.");
    await second.workforce.checkpoint();
    expect(await store.load()).toEqual(saved);
    // A stopped workforce never starts, even if the gate is answered afterwards, and nothing it does can save over the record.
    second.grants.accept();
    await second.grants.activated();
    expect(second.workforce.events.history()).toEqual([]);
    expect(await store.load()).toEqual(saved);
  });

  it("regression: setBudget before Accept persists nothing (the saved checkpoint stays), and the latest edit applies once the workforce starts", async () => {
    const factory = new FakeIDBFactory() as unknown as IDBFactory;
    const { store, saved } = await savedCheckpoint(factory);
    const second = await startBrowserWorkforce(host({ awaitGrantAcceptance: true, durable: true, indexedDB: factory }), { persistDebounceMs: 5 });
    if (!second.ok || !second.grants) throw new Error("no gate");
    const before = second.workforce.capMc;
    second.workforce.setBudget({ usdPerDay: 7 });
    second.workforce.setBudget({ usdPerDay: 9 });
    // Past the (shortened) save debounce: had the edit persisted anything, it would have by now.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(second.workforce.capMc).toBe(before);
    expect(await store.load()).toEqual(saved);
    second.grants.accept();
    await second.grants.activated();
    expect(second.workforce.capMc).toBe(9 * 100_000);
    await second.workforce.stop("done");
  });

  it("regression: a budget edit that lands after the real start but before the gate reads active is applied, not lost", async () => {
    const factory = new FakeIDBFactory() as unknown as IDBFactory;
    const second = await startBrowserWorkforce(host({ awaitGrantAcceptance: true, durable: true, indexedDB: factory }), { persistDebounceMs: 5 });
    if (!second.ok || !second.grants) throw new Error("no gate");
    second.workforce.setBudget({ usdPerDay: 7 }); // before Accept: waits
    let edited = false;
    second.workforce.events.subscribe((event) => {
      // The pending edit is applied the instant the workforce has started, while the gate still reads inactive: another edit lands there.
      if (event.type === "budget.updated" && !edited) {
        edited = true;
        second.workforce.setBudget({ usdPerDay: 9 });
      }
    });
    second.grants.accept();
    await second.grants.activated();
    expect(edited).toBe(true);
    expect(second.workforce.capMc).toBe(9 * 100_000);
    await second.workforce.stop("done");
  });

  it("regression: the gate owns the one real start: start() before Accept is refused, and checkpoint() saves nothing", async () => {
    const factory = new FakeIDBFactory() as unknown as IDBFactory;
    const { store, saved } = await savedCheckpoint(factory);
    const second = await startBrowserWorkforce(host({ awaitGrantAcceptance: true, durable: true, indexedDB: factory }));
    if (!second.ok || !second.grants) throw new Error("no gate");
    await expect(second.workforce.start()).rejects.toThrow(GRANTS_PENDING_MESSAGE);
    await second.workforce.checkpoint();
    expect(second.workforce.events.history()).toEqual([]);
    expect(await store.load()).toEqual(saved);
  });

  it("after Accept the checkpoint is recovered, and a stop then delegates and saves", async () => {
    const factory = new FakeIDBFactory() as unknown as IDBFactory;
    const { store, saved } = await savedCheckpoint(factory);
    const second = await startBrowserWorkforce(host({ awaitGrantAcceptance: true, durable: true, indexedDB: factory }));
    if (!second.ok || !second.grants) throw new Error("no gate");
    second.grants.accept();
    expect(await second.grants.activated()).toBe(true);
    expect(second.workforce.events.history().map((event) => event.type)).toContain("runtime.recovered");
    await second.workforce.stop("closed again");
    const after = await store.load();
    expect(after!.events.length).toBeGreaterThan(saved.events.length);
    expect(after!.events.at(-1)).toMatchObject({ type: "workforce.stopped", reason: "closed again" });
  });

  it("regression: the workforce stamps its id and session on every event, and a recovered history carries the stamp", async () => {
    const factory = new FakeIDBFactory() as unknown as IDBFactory;
    await savedCheckpoint(factory);
    const second = await startBrowserWorkforce(host({ awaitGrantAcceptance: true, durable: true, indexedDB: factory, sessionId: "session-2" }));
    if (!second.ok || !second.grants) throw new Error("no gate");
    expect(second.workforce.scope).toEqual({ workforceId: "app-1/preview/growth", sessionId: "session-2" });
    second.grants.accept();
    await second.grants.activated();
    for (const event of second.workforce.events.history()) expect(event).toMatchObject(second.workforce.scope);
  });
});
