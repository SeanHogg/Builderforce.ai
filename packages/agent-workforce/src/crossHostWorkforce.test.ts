/**
 * The cross-host workforce store wired in (AE-G093): the workforce with an inbox (claim order, poll timer, no self-relay), and
 * `startBrowserWorkforce`'s platform state against a platform that enforces ownership (last starter wins, the loser stops, the
 * non-owner producer), plus the host's stable identity.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModelTransport } from "@builderforce/agent-run";
import type { EnvironmentToolPort } from "@builderforce/agent-env";
import { browserWorkforceEngine, startBrowserWorkforce, type BrowserWorkforceHost } from "./browser.js";
import { fakeFetch, fakeInbox, fakePlatform, MANIFEST, message } from "./crossHostTestKit.js";
import type { FetchJson } from "./fetchJson.js";
import { POLL_MS } from "./eventBus.js";
import { HOST_ID_STORAGE_KEY, stableHostId } from "./hostIdentity.js";
import { readWorkforce } from "./org.js";
import { WORKFORCE_CLAIM_REFUSED, WORKFORCE_OWNED_ELSEWHERE } from "./platformCheckpointStore.js";
import type { PlatformInbox } from "./platformInbox.js";
import { createWorkforce, type WorkforceSnapshot, type WorkforceStore } from "./workforce.js";

afterEach(() => vi.useRealTimers());

describe("createWorkforce with an inbox", () => {
  const model: ModelTransport = { complete: async () => ({ content: "done" }) } as unknown as ModelTransport;
  const environment = (() => ({})) as unknown as () => EnvironmentToolPort;
  const build = (inbox: PlatformInbox, extra: Partial<Parameters<typeof createWorkforce>[0]> = {}) =>
    createWorkforce({ org: readWorkforce(MANIFEST), model, environment, inbox, correlation: { environmentId: "local", runtimeId: "app-1" }, ...extra });

  it("regression: the owner never posts its own events: a published event wakes local agents and goes nowhere else", async () => {
    const inbox = fakeInbox([], vi.fn);
    const workforce = build(inbox);
    await workforce.start();
    workforce.publish("draft.ready", "ready", ["hn:1"]);
    expect(workforce.events.history().find((event) => event.type === "message.sent")).toMatchObject({ event: "draft.ready", to: ["editor"] });
    expect(inbox.post).not.toHaveBeenCalled();
    await workforce.stop();
  });

  it("regression: start delivers another host's event to the subscribed agent as an assignment from the remote publisher, then advances the cursor", async () => {
    const inbox = fakeInbox([[batchOf(message(8))]], vi.fn);
    const workforce = build(inbox);
    await workforce.start();
    expect(workforce.assignments().map((a) => [a.agentId, a.by, a.depth])).toEqual([["editor", "writer", 1]]);
    expect(inbox.advance).toHaveBeenCalledWith("editor", 8);
    expect(workforce.events.history().find((event) => event.type === "message.sent")).toMatchObject({ from: "writer", to: ["editor"], event: "draft.ready" });
    await workforce.idle();
    await workforce.stop();
  });

  it("regression: a delivery the workforce refuses emits no message.sent and consumes nothing", async () => {
    const inbox = fakeInbox([[batchOf(message(8))]], vi.fn);
    const workforce = build(inbox, { limits: { assignments: 0 } });
    await workforce.start();
    expect(workforce.events.history().some((event) => event.type === "message.sent")).toBe(false);
    expect(inbox.advance).not.toHaveBeenCalled();
    await workforce.stop();
  });

  it("regression: a restart replays nothing: the checkpointed ledger keeps a re-read message from being delivered twice", async () => {
    let saved: WorkforceSnapshot | undefined;
    const store: WorkforceStore = { load: () => saved, save: (taken) => void (saved = taken) };
    const first = build(fakeInbox([[batchOf(message(8))]], vi.fn), { store });
    await first.start();
    await first.idle();
    await first.checkpoint();
    await first.stop();
    expect(saved?.published).toContain(JSON.stringify(["editor", "d-8"]));
    // The cursor advance was lost with the old host: the inbox hands the same message again.
    const again = fakeInbox([[batchOf(message(8))]], vi.fn);
    const second = build(again, { store });
    await second.start();
    expect(second.assignments().filter((a) => a.by === "writer")).toHaveLength(1);
    expect(again.advance).toHaveBeenCalledWith("editor", 8);
    await second.idle();
    await second.stop();
  });

  it("regression: a failing inbox is a runtime.error event, and the workforce starts anyway", async () => {
    const inbox = fakeInbox([], vi.fn);
    inbox.read.mockRejectedValue(new Error("down"));
    const workforce = build(inbox);
    await workforce.start();
    expect(workforce.events.history().find((event) => event.type === "runtime.error")).toMatchObject({ where: "inbox" });
    await workforce.stop();
  });

  it("regression: the checkpoint keeps a bounded number of publish and remote keys", async () => {
    let saved: WorkforceSnapshot | undefined;
    const workforce = build(fakeInbox([], vi.fn), { store: { load: () => undefined, save: (taken) => void (saved = taken) } });
    await workforce.start();
    for (let i = 0; i < 5_100; i++) workforce.publish("noise", `n${i}`);
    await workforce.checkpoint();
    expect(saved!.published.length).toBeLessThanOrEqual(5_000);
    await workforce.stop();
  });

  it("regression: start claims the checkpoint (load, then claim) BEFORE it reads the inbox", async () => {
    const order: string[] = [];
    const inbox = fakeInbox([], vi.fn);
    const read = inbox.read;
    inbox.read = vi.fn(async (...args: Parameters<typeof read>) => { order.push("read"); return read(...args); }) as typeof inbox.read;
    const store: WorkforceStore = {
      load: () => { order.push("load"); return undefined; },
      claim: async () => { order.push("claim"); },
      save: () => undefined,
    };
    const workforce = build(inbox, { store });
    await workforce.start();
    expect(order.slice(0, 3)).toEqual(["load", "claim", "read"]);
    await workforce.stop();
  });

  it("regression: a refused claim rejects the start and nothing is read or run", async () => {
    const inbox = fakeInbox([], vi.fn);
    const store: WorkforceStore = { load: () => undefined, claim: async () => { throw new Error(WORKFORCE_CLAIM_REFUSED); }, save: () => undefined };
    const workforce = build(inbox, { store });
    await expect(workforce.start()).rejects.toThrow(WORKFORCE_CLAIM_REFUSED);
    expect(inbox.read).not.toHaveBeenCalled();
    expect(workforce.assignments()).toEqual([]);
  });

  it("regression: the inbox is polled every POLL_MS after a start, and the timer is cleared by stop", async () => {
    vi.useFakeTimers();
    const inbox = fakeInbox([], vi.fn);
    const workforce = build(inbox);
    await workforce.start();
    const afterStart = inbox.read.mock.calls.length;
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(inbox.read.mock.calls.length).toBe(afterStart + 1);
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(inbox.read.mock.calls.length).toBe(afterStart + 2);
    const stopped = workforce.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    await stopped;
    const afterStop = inbox.read.mock.calls.length;
    await vi.advanceTimersByTimeAsync(POLL_MS * 3);
    expect(inbox.read.mock.calls.length).toBe(afterStop);
  });
});

/** One editor page holding `messages`. */
function batchOf(...messages: Array<ReturnType<typeof message>>) {
  return { agentId: "editor", messages, scannedThrough: messages[messages.length - 1]?.seq ?? null, full: false };
}

describe("startBrowserWorkforce platform state", () => {
  const manifest = {
    name: "growth",
    resources: { brain: { type: "ai", models: ["acme/model"] } },
    agents: { writer: { role: "writer", tools: [] }, editor: { role: "editor", tools: [], triggers: [{ event: "draft.ready" }] } },
  };
  const forwarder = { async *forwardAi() { yield new TextEncoder().encode(JSON.stringify({ choices: [{ message: { content: "ok" } }] })); } };
  const hostOf = (over: Partial<BrowserWorkforceHost>): BrowserWorkforceHost => ({
    manifest, relay: forwarder, environment: "preview", applicationId: "app-1", environmentPort: () => ({}) as unknown as EnvironmentToolPort,
    readText: () => undefined, durable: true, hostId: "dev-1", report: vi.fn(), ...over,
  });
  const begin = async (host: BrowserWorkforceHost) => {
    const started = await startBrowserWorkforce(host);
    if (!started.ok) throw new Error("did not start");
    return started.workforce;
  };

  it("regression: a durable host with a platform call keeps its checkpoint on the platform, claimed under the device's id plus a per-start token", async () => {
    const net = fakePlatform();
    const workforce = await begin(hostOf({ platformFetch: net.fetchJson }));
    expect(net.calls[0]).toBe("GET /api/workforce/checkpoint");
    expect(net.puts[0]).toMatchObject({ expectedGeneration: null, ownerHost: expect.stringMatching(/^dev-1\/c-/) });
    expect(net.calls).toContain("GET /api/workforce/inbox");
    await workforce.stop();
  });

  it("regression: a linked launcher uses the platform project across local run ids and an unlinked launcher keeps its checkpoint local", async () => {
    const net = fakePlatform();
    const platformFetch = vi.fn(({ path, ...init }: { path: string; method?: string; body?: string }) => net.fetchJson(path, init));
    const relay = { ...forwarder, platformFetch };
    const start = (applicationId: string, memoryScope?: string) => browserWorkforceEngine(hostOf({ relay, applicationId, memoryScope }));
    const local = await start("temporary-local");
    expect(platformFetch).not.toHaveBeenCalled();
    if (local.ok) await local.session.stop();
    for (const localId of ["temporary-tab", "temporary-container"]) {
      const run = await start(localId, "42");
      expect(run.ok).toBe(true);
      if (run.ok) {
        expect(run.session.workforce.scope.workforceId).toBe("42/preview/growth");
        await run.session.stop();
      }
    }
    const checkpoints = platformFetch.mock.calls.map(([request]) => new URL(request.path, "https://platform.test"))
      .filter((url) => url.pathname.endsWith("/checkpoint"));
    expect(checkpoints.length).toBeGreaterThan(1);
    expect(checkpoints.every((url) => url.searchParams.get("applicationId") === "42")).toBe(true);
  });

  it("regression: the relay's platformFetch is the same condition agent memory uses", async () => {
    const platformFetch = vi.fn(async () => ({ status: 404, body: null }));
    const relay = { ...forwarder, platformFetch };
    const started = await startBrowserWorkforce(hostOf({ relay })).catch(() => undefined);
    expect(platformFetch).toHaveBeenCalledWith(expect.objectContaining({ path: expect.stringContaining("/api/workforce/checkpoint") }));
    if (started?.ok) await started.workforce.stop();
  });

  it("regression: without a durable policy, or without a platform call, nothing goes to the platform", async () => {
    const net = fakeFetch();
    const notDurable = await startBrowserWorkforce(hostOf({ durable: false, platformFetch: net.fetchJson }));
    const offline = await startBrowserWorkforce(hostOf({ durable: true, indexedDB: undefined }));
    expect(net.calls).toHaveLength(0);
    for (const started of [notDurable, offline]) if (started.ok) await started.workforce.stop();
  });

  it("regression: a platform checkpoint that cannot be loaded is reported as an error and refuses the start, with no create-only save", async () => {
    const net = fakeFetch({ status: 500 });
    const host = hostOf({ platformFetch: net.fetchJson });
    await expect(startBrowserWorkforce(host)).rejects.toThrow("500");
    expect(host.report).toHaveBeenCalledWith("error", "agents", expect.stringContaining("500"));
    expect(net.calls).toHaveLength(1);
  });

  it("regression: LAST STARTER WINS: a second start takes the workforce, and the first stops and reports at its next save while the second keeps running", async () => {
    const net = fakePlatform();
    const hostA = hostOf({ platformFetch: net.fetchJson, hostId: "dev-a" });
    const a = await begin(hostA);
    const b = await begin(hostOf({ platformFetch: net.fetchJson, hostId: "dev-b" }));
    expect(net.checkpoint()?.ownerHost).toMatch(/^dev-b\/c-/);
    await a.checkpoint();
    await vi.waitFor(() => expect(a.events.history().some((event) => event.type === "workforce.stopped")).toBe(true));
    expect(hostA.report).toHaveBeenCalledWith("error", "agents", WORKFORCE_OWNED_ELSEWHERE);
    expect(b.events.history().some((event) => event.type === "workforce.stopped")).toBe(false);
    await b.stop();
  });

  it("regression: a deposed owner learns it lost at its next inbox read (not_owner), stops, and reports once", async () => {
    vi.useFakeTimers();
    const net = fakePlatform();
    const hostA = hostOf({ platformFetch: net.fetchJson, hostId: "dev-a" });
    const a = await begin(hostA);
    net.takeOver("dev-b/c-new");
    await vi.advanceTimersByTimeAsync(POLL_MS);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(a.events.history().some((event) => event.type === "workforce.stopped")).toBe(true);
    expect(hostA.report).toHaveBeenCalledWith("error", "agents", WORKFORCE_OWNED_ELSEWHERE);
    expect((hostA.report as ReturnType<typeof vi.fn>).mock.calls.filter((call) => call[2] === WORKFORCE_OWNED_ELSEWHERE)).toHaveLength(1);
  });

  it("regression: two tabs on ONE device get distinct claim tokens; the earlier tab stops and stops saving, with no endless overwrite", async () => {
    const net = fakePlatform();
    const first = await begin(hostOf({ platformFetch: net.fetchJson, hostId: "dev-1" }));
    const second = await begin(hostOf({ platformFetch: net.fetchJson, hostId: "dev-1" }));
    const owners = net.puts.map((put) => put.ownerHost);
    expect(owners[0]).not.toBe(owners[1]);
    await first.checkpoint();
    await vi.waitFor(() => expect(first.events.history().some((event) => event.type === "workforce.stopped")).toBe(true));
    const putsAfterLoss = net.puts.length;
    first.publish("draft.ready", "after the loss");
    await first.checkpoint();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(net.puts).toHaveLength(putsAfterLoss);
    expect(net.checkpoint()?.ownerHost).toBe(owners[1]);
    await second.stop();
  });

  it("regression: a claim another start wins first refuses THIS start: it rejects with WORKFORCE_CLAIM_REFUSED and reads no inbox", async () => {
    const net = fakePlatform();
    let armed = false;
    const fetchJson: FetchJson = async (path, init) => {
      if (init?.method === "PUT" && !armed) {
        armed = true;
        net.takeOver("dev-x/c-first");
      }
      return net.fetchJson(path, init);
    };
    const host = hostOf({ platformFetch: fetchJson });
    await expect(startBrowserWorkforce(host)).rejects.toThrow(WORKFORCE_CLAIM_REFUSED);
    expect(host.report).toHaveBeenCalledWith("error", "agents", expect.stringContaining(WORKFORCE_CLAIM_REFUSED));
    expect(net.calls.some((call) => call.endsWith("/api/workforce/inbox"))).toBe(false);
    expect(net.checkpoint()?.ownerHost).toBe("dev-x/c-first");
  });

  it("regression: a host that lost ownership still PRODUCES: the event its UI publishes is posted to the inbox and the owner runs it", async () => {
    const net = fakePlatform();
    const a = await begin(hostOf({ platformFetch: net.fetchJson, hostId: "dev-a" }));
    const b = await begin(hostOf({ platformFetch: net.fetchJson, hostId: "dev-b" }));
    await a.checkpoint();
    await vi.waitFor(() => expect(a.events.history().some((event) => event.type === "workforce.stopped")).toBe(true));
    a.publish("draft.ready", "from the deposed host");
    await vi.waitFor(() => expect(net.messages).toHaveLength(1));
    expect(net.messages[0]).toMatchObject({ fromAgent: "host", event: "draft.ready", originHost: "dev-a", deliveryId: expect.stringContaining("dev-a/c-") });
    await b.checkpoint(); // the owner's next pull
    await vi.waitFor(() => expect(b.assignments().some((assignment) => assignment.agentId === "editor")).toBe(true));
    expect(net.cursor("editor")).toBeGreaterThan(0);
    await b.idle();
    await b.stop();
  });

  it("regression: the owner posts nothing of its own", async () => {
    const net = fakePlatform();
    const owner = await begin(hostOf({ platformFetch: net.fetchJson }));
    owner.publish("draft.ready", "mine");
    await owner.idle();
    expect(net.messages).toHaveLength(0);
    await owner.stop();
  });
});

describe("stableHostId", () => {
  const memory = () => {
    const kept = new Map<string, string>();
    return { kept, storage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) } };
  };

  it("regression: generates an id once, keeps it under the namespaced key, and returns the same id on every launch", () => {
    const { kept, storage } = memory();
    const first = stableHostId({ storage, sessionFallback: "s-1", onError: vi.fn() });
    expect(first).toMatch(/^host-/);
    expect(kept.get(HOST_ID_STORAGE_KEY)).toBe(first);
    expect(stableHostId({ storage, sessionFallback: "s-2", onError: vi.fn() })).toBe(first);
  });

  it("regression: a storage that refuses falls back to the session id and says why", () => {
    const onError = vi.fn();
    const storage = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
    expect(stableHostId({ storage, sessionFallback: "s-1", onError })).toBe("s-1");
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("quota"));
  });
});
