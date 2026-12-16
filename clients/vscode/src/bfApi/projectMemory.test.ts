import { createMemoryLocalFirstStore, writeLocalProjectMemoryFacts, type EntityDestination } from "@builderforce/local-first";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { claimProjectRunLearning, createProjectDataSnapshots, projectDataSnapshotKey, type ProjectDataSnapshots } from "../localFirst/projectDataSnapshots";

const host = vi.hoisted(() => ({
  online: true,
  synchronize: true,
  key: "one",
  store: undefined as ProjectDataSnapshots | undefined,
  destination: undefined as EntityDestination | undefined,
  transport: vi.fn(),
}));
vi.mock("./projectSnapshotScope", () => ({
  projectSnapshotNetworkAllowed: () => host.online,
  projectSnapshotSyncAllowed: () => host.online && host.synchronize,
  projectSnapshotScope: async () => ({ key: host.key, store: host.store, destination: host.destination }),
  projectSnapshotUnavailable: (error: unknown) => error instanceof TypeError,
}));
vi.mock("./transport", () => ({ authed: host.transport }));
vi.mock("./session", () => ({ onSessionChange: () => {} }));
vi.mock("@seanhogg/builderforce-brain-embedded", () => import("../../../../packages/brain-embedded/src/evermindMemory"));

import { forgetProjectFact, projectEvermindHooks, recallProjectFacts, rememberProjectFact } from "./projectMemory";

const secrets = {} as never;

beforeEach(() => {
  host.online = true;
  host.synchronize = true;
  host.key = "one";
  host.destination = undefined;
  host.store = createProjectDataSnapshots(createMemoryLocalFirstStore(), "device");
  host.transport.mockReset();
});

describe("project fact snapshots", () => {
  it("recalls the scoped outbox projection offline and masks cached content after a tombstone", async () => {
    const store = createMemoryLocalFirstStore();
    const destination = { kind: "bound", tenantId: "8", projectId: "7" } as const;
    host.destination = destination;
    host.store = createProjectDataSnapshots(store, "device");
    const write = (statement?: string) => writeLocalProjectMemoryFacts(store, {
      destination, deviceId: "device", occurredAt: "2026-11-28T12:00:00Z", changes: [{ key: "build", statement }],
    });
    await write("The build uses a signed artifact.");
    host.online = false;
    const facts = await recallProjectFacts(secrets, 7, "artifact");
    expect(facts).toMatchObject([{ key: expect.stringMatching(/^imported-memory:/), content: "The build uses a signed artifact." }]);
    host.online = true;
    host.transport.mockResolvedValue({ facts });
    await recallProjectFacts(secrets, 7);
    await write();
    host.online = false;
    expect(await recallProjectFacts(secrets, 7)).toEqual([]);
  });

  it("recalls a previously seen fact with network denied and isolates workspace scope", async () => {
    const facts = [{ key: "startup", content: "Use the signed-off boot sequence." }];
    host.transport.mockResolvedValue({ facts });
    expect(await recallProjectFacts(secrets, 7)).toEqual(facts);
    host.online = false;
    expect(await recallProjectFacts(secrets, 7, "boot")).toEqual(facts);
    host.key = "other-workspace";
    expect(await recallProjectFacts(secrets, 7)).toEqual([]);
    expect(host.transport).toHaveBeenCalledTimes(1);
  });

  it("recalls canonical project facts before the first token exchange on an offline restart", async () => {
    const store = createMemoryLocalFirstStore();
    const destination = { kind: "bound", tenantId: "8", projectId: "7" } as const;
    host.store = createProjectDataSnapshots(store, "device");
    host.transport.mockImplementationOnce(async () => {
      // A first successful project read also establishes the session's destination.
      host.destination = destination;
      return { facts: [] };
    });
    expect(await recallProjectFacts(secrets, 7)).toEqual([]);
    await writeLocalProjectMemoryFacts(store, {
      destination, deviceId: "device", occurredAt: "2026-11-28T12:00:00Z",
      changes: [{ key: "build", statement: "The build uses a signed artifact." }],
    });
    host.store = createProjectDataSnapshots(createMemoryLocalFirstStore(await store.export()), "device");
    host.online = false;
    host.destination = undefined;
    expect(await recallProjectFacts(secrets, 7, "artifact")).toMatchObject([{ content: "The build uses a signed artifact." }]);
    host.key = "other-credential";
    expect(await recallProjectFacts(secrets, 7, "artifact")).toEqual([]);
    expect(host.transport).toHaveBeenCalledTimes(1);
  });

  it("persists an offline edit and tombstone and replays them after network permission returns", async () => {
    host.transport.mockResolvedValue({ facts: [{ key: "old", content: "obsolete" }] });
    await recallProjectFacts(secrets, 7);
    host.online = false;
    expect(await rememberProjectFact(secrets, 7, "new", "recent note", { sourceRunId: "run-123" })).toEqual({ ok: true });
    expect(await forgetProjectFact(secrets, 7, "old")).toBe(true);
    expect(await recallProjectFacts(secrets, 7)).toEqual([{ key: "new", content: "recent note" }]);
    expect(host.transport).toHaveBeenCalledTimes(1);
    host.online = true;
    host.transport.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ facts: [{ key: "new", content: "recent note" }] });
    expect(await recallProjectFacts(secrets, 7)).toEqual([{ key: "new", content: "recent note" }]);
    expect(host.transport.mock.calls.slice(1, 3).map(([, path, options]) => [path, options.method])).toEqual([
      ["/api/projects/7/facts", "POST"], ["/api/projects/7/facts/old", "DELETE"],
    ]);
  });

  it("reopens a pending edit and holds it while sync is disabled", async () => {
    const store = createMemoryLocalFirstStore();
    host.store = createProjectDataSnapshots(store, "device");
    host.online = false;
    expect(await rememberProjectFact(secrets, 7, "note", "shelved")).toEqual({ ok: true });
    host.store = createProjectDataSnapshots(createMemoryLocalFirstStore(await store.export()), "device");
    host.online = true;
    host.synchronize = false;
    host.transport.mockResolvedValue({ facts: [{ key: "note", content: "old version" }] });
    expect(await recallProjectFacts(secrets, 7)).toEqual([{ key: "note", content: "shelved" }]);
    expect(host.transport.mock.calls).toEqual([[secrets, "/api/projects/7/facts?limit=5"]]);
  });

  it("keeps credentials out of snapshot keys and claims each completed run and policy once after reopening", async () => {
    const scope = { platform: "https://example.test/gateway", credential: "secret-key", workspace: 8, projectId: 7 };
    const key = projectDataSnapshotKey(scope);
    expect(key).not.toContain(scope.credential);
    expect(projectDataSnapshotKey({ ...scope, workspace: 9 })).not.toBe(key);
    const store = createMemoryLocalFirstStore();
    const claim = () => claimProjectRunLearning(store, "device", "run-123", "policy-1");
    expect((await Promise.all([claim(), claim()])).sort()).toEqual([false, true]);
    const reopened = createMemoryLocalFirstStore(await store.export());
    expect(await claimProjectRunLearning(reopened, "device", "run-123", "policy-1")).toBe(false);
    expect(await claimProjectRunLearning(reopened, "device", "run-123", "policy-2")).toBe(true);
  });
});

describe("Brain Evermind recall snapshots", () => {
  const observed = {
    seeded: true, version: 12, mode: "connected" as const,
    items: [{ id: 3, text: "The build uses a signed artifact.", score: 0.9, tier: "chat" as const }],
  };

  it("preserves exact chat recall across restart and leaves offline answers to the run", async () => {
    const store = createMemoryLocalFirstStore();
    host.store = createProjectDataSnapshots(store, "device");
    host.transport.mockResolvedValue(observed);
    expect(await projectEvermindHooks(secrets, 7, 18).recall("build")).toEqual(observed);
    host.store = createProjectDataSnapshots(createMemoryLocalFirstStore(await store.export()), "device");
    host.online = false;
    const hooks = projectEvermindHooks(secrets, 7, 18);
    expect(await hooks.recall("build")).toEqual({ ...observed, mode: "offline-frozen" });
    expect(await hooks.recall("different")).toBeNull();
    expect(await projectEvermindHooks(secrets, 7, 19).recall("build")).toBeNull();
    expect(await hooks.answer?.("build", { toolsAvailable: true })).toBeNull();
    await hooks.cacheAnswer?.("build", "done");
    host.key = "other-credential";
    expect(await hooks.recall("build")).toBeNull();
    expect(host.transport).toHaveBeenCalledTimes(1);
  });

  it("uses the snapshot on a transport failure and clears it after a server refusal", async () => {
    const hooks = projectEvermindHooks(secrets, 7);
    host.transport.mockResolvedValueOnce(observed);
    await hooks.recall("build");
    host.transport.mockRejectedValueOnce(new TypeError("network"));
    expect(await hooks.recall("build")).toEqual({ ...observed, mode: "offline-frozen" });
    host.transport.mockRejectedValueOnce(Object.assign(new Error("permission"), { status: 403 }));
    expect(await hooks.recall("build")).toBeNull();
    host.online = false;
    expect(await hooks.recall("build")).toBeNull();
  });

  it("discards a response if its credential scope changes in flight", async () => {
    const hooks = projectEvermindHooks(secrets, 7);
    host.transport.mockImplementationOnce(async () => {
      host.key = "other-credential";
      return observed;
    });
    expect(await hooks.recall("build")).toBeNull();
    host.online = false;
    host.key = "one";
    expect(await hooks.recall("build")).toBeNull();
  });
});
