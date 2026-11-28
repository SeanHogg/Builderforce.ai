import { createMemoryLocalFirstStore } from "@builderforce/local-first";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { claimProjectRunLearning, createProjectDataSnapshots, projectDataSnapshotKey, type ProjectDataSnapshots } from "../localFirst/projectDataSnapshots";

const host = vi.hoisted(() => ({
  online: true,
  key: "one",
  store: undefined as ProjectDataSnapshots | undefined,
  transport: vi.fn(),
}));
vi.mock("./projectSnapshotScope", () => ({
  projectSnapshotNetworkAllowed: () => host.online,
  projectSnapshotScope: async () => ({ key: host.key, store: host.store }),
  projectSnapshotUnavailable: (error: unknown) => error instanceof TypeError,
}));
vi.mock("./transport", () => ({ authed: host.transport }));
vi.mock("./session", () => ({ onSessionChange: () => {} }));
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({ projectMemoryHooks: () => ({}) }));

import { forgetProjectFact, recallProjectFacts, rememberProjectFact } from "./projectMemory";

const secrets = {} as never;

beforeEach(() => {
  host.online = true;
  host.key = "one";
  host.store = createProjectDataSnapshots(createMemoryLocalFirstStore(), "device");
  host.transport.mockReset();
});

describe("project fact snapshots", () => {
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
