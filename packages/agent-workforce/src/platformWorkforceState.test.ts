/**
 * The cross-host workforce store (AE-G093): the platform checkpoint store (claim, last-starter-wins, nonce adoption), the inbox
 * client and the owner's cross-host bus, over fakes. The workforce and host wiring is in `crossHostWorkforce.test.ts`.
 */
import { describe, expect, it, vi } from "vitest";
import { createCrossHostBus, type RemoteDelivery } from "./crossHostBus.js";
import { batch, fakeFetch, fakeInbox, MANIFEST, message, snapshot } from "./crossHostTestKit.js";
import type { FetchJson } from "./fetchJson.js";
import { readWorkforce } from "./org.js";
import { platformCheckpointStore, WORKFORCE_CLAIM_REFUSED, WORKFORCE_OWNED_ELSEWHERE } from "./platformCheckpointStore.js";
import { isNotOwner, platformInbox, type InboxBatch, type PlatformInbox } from "./platformInbox.js";

const storeOptions = (fetchJson: FetchJson, over: { onError?: () => void; onLost?: () => void } = {}) =>
  ({ fetchJson, applicationId: "app-1", environment: "preview", ownerHost: "host-a/c1", onError: over.onError ?? vi.fn(), ...(over.onLost ? { onLost: over.onLost } : {}) });

describe("platformCheckpointStore", () => {
  it("regression: loads nothing on a 404 and creates (expectedGeneration null) on the first save, with this start's claim token and a nonce", async () => {
    const net = fakeFetch({ status: 404 }, { status: 200, body: { generation: 1 } });
    const store = platformCheckpointStore(storeOptions(net.fetchJson));
    expect(await store.load()).toBeUndefined();
    expect(net.calls[0]!.path).toBe("/api/workforce/checkpoint?applicationId=app-1&environment=preview");
    await store.save(snapshot(1));
    expect(net.calls[1]!.init!.method).toBe("PUT");
    expect(net.bodyOf(1)).toMatchObject({ expectedGeneration: null, snapshotVersion: 1, ownerHost: "host-a/c1", saveId: expect.stringMatching(/^save-/) });
  });

  it("regression: generations chain across saves, starting from the loaded one", async () => {
    const net = fakeFetch({ status: 200, body: { generation: 4, snapshot: snapshot(9) } }, { status: 200, body: { generation: 5 } }, { status: 200, body: { generation: 6 } });
    const store = platformCheckpointStore(storeOptions(net.fetchJson));
    expect((await store.load())?.savedAt).toBe(9);
    await store.save(snapshot(10));
    await store.save(snapshot(11));
    expect([net.bodyOf(1).expectedGeneration, net.bodyOf(2).expectedGeneration]).toEqual([4, 5]);
  });

  it("regression: a 409 from a newer start is lost ownership: reported once, onLost once, owned() false, and every later save is a no-op", async () => {
    const net = fakeFetch({ status: 404 }, { status: 409, body: { generation: 7, ownerHost: "host-b/c2", lastSaveId: "theirs" } });
    const onError = vi.fn();
    const onLost = vi.fn();
    const store = platformCheckpointStore(storeOptions(net.fetchJson, { onError, onLost }));
    await store.load();
    await store.save(snapshot(1));
    expect(onError).toHaveBeenCalledWith(WORKFORCE_OWNED_ELSEWHERE);
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(store.owned()).toBe(false);
    await store.save(snapshot(2));
    await store.save(snapshot(3));
    expect(net.calls).toHaveLength(2);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  /** A platform whose first PUT answers `conflict(nonce)`; later PUTs succeed at generation 6, 7. */
  function conflicting(conflict: (nonce: string) => unknown) {
    const nonces: string[] = [];
    let next = 6;
    const fetchJson: FetchJson = async (_path, init) => {
      if (init?.method !== "PUT") return { status: 200, body: { generation: 4, snapshot: snapshot(9) } };
      const { saveId } = JSON.parse(String(init.body)) as { saveId: string };
      nonces.push(saveId);
      return nonces.length === 1 ? { status: 409, body: conflict(saveId) } : { status: 200, body: { generation: next++ } };
    };
    return { fetchJson, nonces };
  }

  it("regression: a 409 carrying THIS attempt's nonce one generation ahead is our own lost response: adopted, retried once, still owned", async () => {
    const net = conflicting((nonce) => ({ generation: 5, ownerHost: "host-a/c1", lastSaveId: nonce }));
    const onLost = vi.fn();
    const store = platformCheckpointStore(storeOptions(net.fetchJson, { onLost }));
    await store.load();
    await store.save(snapshot(10));
    expect(net.nonces).toHaveLength(2);
    expect(new Set(net.nonces).size).toBe(2); // the retry carries a fresh nonce
    expect(store.owned()).toBe(true);
    expect(onLost).not.toHaveBeenCalled();
  });

  it("regression: a dropped PUT response is replayed with the same save id before adopting the committed generation", async () => {
    const bodies: Array<{ expectedGeneration: number | null; saveId: string }> = [];
    const fetchJson: FetchJson = async (_path, init) => {
      const body = JSON.parse(String(init?.body));
      bodies.push(body);
      if (bodies.length === 1) throw new Error("connection closed after commit");
      if (bodies.length === 2) return { status: 409, body: { generation: 1, lastSaveId: bodies[0]!.saveId } };
      return { status: 200, body: { generation: 2 } };
    };
    const onError = vi.fn();
    const store = platformCheckpointStore(storeOptions(fetchJson, { onError }));
    await store.save(snapshot(1));
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("connection closed"));
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]!.expectedGeneration).toBe(1);
    expect(store.owned()).toBe(true);
  });

  it("regression: a 409 with another save's nonce is NOT adopted even when it names this device's host id one generation ahead", async () => {
    const net = conflicting(() => ({ generation: 5, ownerHost: "host-a/c2", lastSaveId: "the-other-tab" }));
    const onLost = vi.fn();
    const store = platformCheckpointStore(storeOptions(net.fetchJson, { onLost }));
    await store.load();
    await store.save(snapshot(10));
    expect(net.nonces).toHaveLength(1);
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(store.owned()).toBe(false);
  });

  it("regression: our nonce but more than one generation ahead is not adopted either", async () => {
    const net = conflicting((nonce) => ({ generation: 9, ownerHost: "host-a/c1", lastSaveId: nonce }));
    const onLost = vi.fn();
    await platformCheckpointStore(storeOptions(net.fetchJson, { onLost })).save(snapshot(1));
    expect(onLost).toHaveBeenCalledTimes(1);
  });

  it("regression: claim takes the checkpoint with the loaded generation, and a refused claim throws without announcing a loss", async () => {
    const net = fakeFetch({ status: 200, body: { generation: 4, snapshot: snapshot(9) } }, { status: 200, body: { generation: 5 } });
    const onLost = vi.fn();
    const store = platformCheckpointStore(storeOptions(net.fetchJson, { onLost }));
    const loaded = await store.load();
    await store.claim(loaded!);
    expect(net.bodyOf(1)).toMatchObject({ expectedGeneration: 4, ownerHost: "host-a/c1" });
    const refused = fakeFetch({ status: 404 }, { status: 409, body: { generation: 1, ownerHost: "host-b/c2", lastSaveId: "theirs" } });
    const refusedStore = platformCheckpointStore(storeOptions(refused.fetchJson, { onLost }));
    await refusedStore.load();
    await expect(refusedStore.claim(snapshot(1))).rejects.toThrow(WORKFORCE_CLAIM_REFUSED);
    expect(refusedStore.owned()).toBe(false);
    expect(onLost).not.toHaveBeenCalled();
  });

  it("regression: surrender (ownership found lost on an inbox read) stops every later save", async () => {
    const net = fakeFetch({ status: 404 });
    const store = platformCheckpointStore(storeOptions(net.fetchJson));
    await store.load();
    store.surrender();
    await store.save(snapshot(1));
    expect(net.calls).toHaveLength(1);
  });

  it("regression: a checkpoint that cannot be loaded rejects, and the store then saves or claims nothing (no create-only guess)", async () => {
    const net = fakeFetch({ status: 500 });
    const store = platformCheckpointStore(storeOptions(net.fetchJson));
    await expect(store.load()).rejects.toThrow("500");
    expect(store.owned()).toBe(false);
    await store.save(snapshot(1));
    await expect(store.claim(snapshot(1))).rejects.toThrow();
    expect(net.calls).toHaveLength(1);
  });

  it("throws on a failed save (the workforce reports it) and ignores a snapshot of another version", async () => {
    const failing = fakeFetch({ status: 500 });
    await expect(platformCheckpointStore(storeOptions(failing.fetchJson)).save(snapshot(1))).rejects.toThrow("500");
    const old = fakeFetch({ status: 200, body: { generation: 1, snapshot: { version: 2 } } });
    expect(await platformCheckpointStore(storeOptions(old.fetchJson)).load()).toBeUndefined();
  });
});

describe("platformInbox", () => {
  const inbox = (net: ReturnType<typeof fakeFetch>) => platformInbox({ fetchJson: net.fetchJson, applicationId: "app-1", environment: "preview", originHost: "dev-a", ownerHost: "dev-a/c1" });

  it("regression: posts with the caller's deliveryId and the device's STABLE id as the origin", async () => {
    const net = fakeFetch({ status: 201, body: { seq: 3, duplicate: false } });
    expect(await inbox(net).post({ deliveryId: "dev-a/c1:event-1", fromAgent: "host", event: "x", summary: "s" })).toEqual({ seq: 3, duplicate: false });
    expect(net.bodyOf(0)).toMatchObject({ applicationId: "app-1", environment: "preview", deliveryId: "dev-a/c1:event-1", fromAgent: "host", originHost: "dev-a" });
  });

  it("regression: ONE read names every listener and the claim token as the owner; the cursor advance names the owner too", async () => {
    const net = fakeFetch({ status: 200, body: { batches: [{ agentId: "editor", messages: [], scannedThrough: null, full: false }] } }, { status: 200, body: { seq: 2 } });
    expect(await inbox(net).read(["editor", "qa"], 20)).toHaveLength(1);
    expect(net.calls[0]!.path).toContain("agentIds=editor%2Cqa");
    expect(net.calls[0]!.path).toContain("ownerHost=dev-a%2Fc1");
    expect(net.calls[0]!.path).toContain("limit=20");
    await inbox(net).advance("editor", 2);
    expect(net.calls[1]!.path).toBe("/api/workforce/inbox/cursor");
    expect(net.bodyOf(1)).toMatchObject({ agentId: "editor", seq: 2, ownerHost: "dev-a/c1" });
  });

  it("throws on a non-2xx answer, and tells a not_owner refusal from any other", async () => {
    await expect(inbox(fakeFetch({ status: 503 })).read(["editor"])).rejects.toThrow("503");
    const refusal = await inbox(fakeFetch({ status: 409, body: { error: "not_owner", ownerHost: "dev-b/c2" } })).read(["editor"]).catch((error: unknown) => error);
    expect(isNotOwner(refusal)).toBe(true);
    expect(isNotOwner(new Error("503"))).toBe(false);
  });
});

function bus(inbox: PlatformInbox, over: { okFor?: (delivery: RemoteDelivery) => boolean; eventDepth?: number; ledger?: Set<string>; active?: () => boolean; manifest?: typeof MANIFEST } = {}) {
  const delivered: Array<[string, RemoteDelivery]> = [];
  const report = vi.fn();
  const ledger = over.ledger ?? new Set<string>();
  const instance = createCrossHostBus({
    inbox,
    org: readWorkforce(over.manifest ?? MANIFEST),
    eventDepth: over.eventDepth ?? 4,
    ledger,
    active: over.active ?? (() => true),
    deliver: (agentId, delivery) => { delivered.push([agentId, delivery]); return { ok: over.okFor?.(delivery) ?? true }; },
    report,
  });
  return { instance, delivered, report, ledger };
}

describe("createCrossHostBus", () => {
  it("regression: remote events are delivered to subscribed agents, marked remote:, and the cursor advances past them", async () => {
    const inbox = fakeInbox([[batch("editor", [message(4), message(5, { payload: { depth: 2, refs: ["hn:1"] } })])]], vi.fn);
    const { instance, delivered, ledger } = bus(inbox);
    await instance.pull();
    expect(inbox.read).toHaveBeenCalledWith(["editor"], 100);
    expect(delivered.map(([agentId, d]) => [agentId, d.task, d.depth])).toEqual([["editor", "draft.ready: draft 4", 1], ["editor", "draft.ready: draft 5\nReferences: hn:1", 2]]);
    expect(inbox.advance).toHaveBeenCalledWith("editor", 5);
    expect([...ledger]).toEqual([JSON.stringify(["editor", "d-4"]), JSON.stringify(["editor", "d-5"])]);
  });

  it("regression: ONE read answers every listener, not one read per agent", async () => {
    const manifest = { ...MANIFEST, agents: { ...MANIFEST.agents, qa: { role: "qa", tools: [], triggers: [{ event: "draft.ready" }] } } } as typeof MANIFEST;
    const inbox = fakeInbox([], vi.fn);
    await bus(inbox, { manifest }).instance.pull();
    expect(inbox.read).toHaveBeenCalledTimes(1);
    expect(inbox.read).toHaveBeenCalledWith(["editor", "qa"], 100);
  });

  it("regression: each subscribed agent receives the same remote message once across repeated pages", async () => {
    const manifest = { ...MANIFEST, agents: { ...MANIFEST.agents, qa: { role: "qa", triggers: [{ event: "draft.ready" }] } } } as typeof MANIFEST;
    const pages = ["editor", "qa"].map((id) => batch(id, [message(1)]));
    const { instance, delivered } = bus(fakeInbox([pages, pages], vi.fn), { manifest });
    await instance.pull();
    await instance.pull();
    expect(delivered.map(([id]) => id)).toEqual(["editor", "qa"]);
  });

  it("regression: an agent no message woke still advances to what its page scanned, so retention can run on a single host", async () => {
    const inbox = fakeInbox([[batch("editor", [], { scannedThrough: 7 })]], vi.fn);
    const { instance, delivered } = bus(inbox);
    await instance.pull();
    expect(delivered).toEqual([]);
    expect(inbox.advance).toHaveBeenCalledWith("editor", 7);
  });

  it("regression: a full page is followed by another read for that agent alone", async () => {
    const inbox = fakeInbox([[batch("editor", [message(1)], { full: true })], [batch("editor", [message(2)])]], vi.fn);
    const { instance, delivered } = bus(inbox);
    await instance.pull();
    expect(delivered.map(([, d]) => d.deliveryId)).toEqual(["d-1", "d-2"]);
    expect(inbox.read).toHaveBeenCalledTimes(2);
    expect(inbox.read).toHaveBeenLastCalledWith(["editor"], 100);
    expect(inbox.advance).toHaveBeenCalledWith("editor", 1);
    expect(inbox.advance).toHaveBeenCalledWith("editor", 2);
  });

  it("regression: never delivers an event back to its publisher, a chain past eventDepth, or an event the agent is not subscribed to, but still consumes them", async () => {
    const inbox = fakeInbox([[batch("editor", [message(1, { fromAgent: "editor" }), message(2, { payload: { depth: 9 } }), message(3, { event: "other.thing" })])]], vi.fn);
    const { instance, delivered } = bus(inbox);
    await instance.pull();
    expect(delivered).toEqual([]);
    expect(inbox.advance).toHaveBeenCalledWith("editor", 3);
  });

  it("regression: a restart replays nothing: what the ledger holds (remote:) is consumed, not delivered", async () => {
    const inbox = fakeInbox([[batch("editor", [message(1), message(2), message(3)])]], vi.fn);
    const { instance, delivered } = bus(inbox, { ledger: new Set(["remote:d-1", "remote:d-2"]) });
    await instance.pull();
    expect(delivered.map(([, d]) => d.deliveryId)).toEqual(["d-3"]);
    expect(inbox.advance).toHaveBeenCalledWith("editor", 3);
  });

  it("regression: a delivery the workforce refuses mid-page advances only to the previous seq and is not marked, so a later pull retries it", async () => {
    const inbox = fakeInbox([[batch("editor", [message(1), message(2), message(3)])]], vi.fn);
    const { instance, delivered, ledger } = bus(inbox, { okFor: (d) => d.deliveryId !== "d-2" });
    await instance.pull();
    expect(delivered.map(([, d]) => d.deliveryId)).toEqual(["d-1", "d-2"]);
    expect(inbox.advance).toHaveBeenCalledTimes(1);
    expect(inbox.advance).toHaveBeenCalledWith("editor", 1);
    expect(ledger.has(JSON.stringify(["editor", "d-2"]))).toBe(false);
  });

  it("regression: a refusal of the first message advances nothing", async () => {
    const inbox = fakeInbox([[batch("editor", [message(1), message(2)])]], vi.fn);
    const { instance } = bus(inbox, { okFor: () => false });
    await instance.pull();
    expect(inbox.advance).not.toHaveBeenCalled();
  });

  it("regression: a failed read or advance is reported and never throws out of pull", async () => {
    const reading = fakeInbox([], vi.fn);
    reading.read.mockRejectedValue(new Error("down"));
    const a = bus(reading);
    await expect(a.instance.pull()).resolves.toBeUndefined();
    expect(a.report).toHaveBeenCalledWith(expect.any(Error), "read");
    const advancing = fakeInbox([[batch("editor", [message(1)])]], vi.fn);
    advancing.advance.mockRejectedValue(new Error("down"));
    const b = bus(advancing);
    await b.instance.pull();
    expect(b.report).toHaveBeenCalledWith(expect.any(Error), "advance");
  });

  it("regression: pulls coalesce: while one runs at most one more waits", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let reads = 0;
    const slow: PlatformInbox = { ...fakeInbox([], vi.fn), read: async (): Promise<InboxBatch[]> => { reads++; if (reads === 1) await gate; return []; } };
    const { instance } = bus(slow);
    const first = instance.pull();
    const second = instance.pull();
    const third = instance.pull();
    expect(third).toBe(second);
    release();
    await Promise.all([first, second, third]);
    expect(reads).toBe(2);
  });

  it("regression: an inactive workforce (stopped, or ownership lost) does not pull", async () => {
    const inbox = fakeInbox([[batch("editor", [message(1)])]], vi.fn);
    const { instance, delivered } = bus(inbox, { active: () => false });
    await instance.pull();
    expect(inbox.read).not.toHaveBeenCalled();
    expect(delivered).toEqual([]);
  });
});
