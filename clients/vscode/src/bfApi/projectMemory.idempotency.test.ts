/**
 * regression (MEM-G124): every rememberProjectFact POST carries an `Idempotency-Key`
 * derived from the project, the change's journaled write id and the exact body, so a
 * retried or outbox-replayed write is recognised by the API's idempotent replay.
 */
import { createMemoryLocalFirstStore } from "@builderforce/local-first";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createProjectDataSnapshots, type ProjectDataSnapshots } from "../localFirst/projectDataSnapshots";

const host = vi.hoisted(() => ({
  online: true,
  store: undefined as ProjectDataSnapshots | undefined,
  transport: vi.fn(),
}));
vi.mock("./projectSnapshotScope", () => ({
  projectSnapshotNetworkAllowed: () => host.online,
  projectSnapshotSyncAllowed: () => host.online,
  projectSnapshotScope: async () => ({ key: "one", store: host.store }),
  projectSnapshotUnavailable: (error: unknown) => error instanceof TypeError,
}));
vi.mock("./transport", () => ({ authed: host.transport }));
vi.mock("./session", () => ({ onSessionChange: () => {} }));
vi.mock("@seanhogg/builderforce-brain-embedded", () => import("../../../../packages/brain-embedded/src/evermindMemory"));

import { projectFactWriteKey, rememberProjectFact } from "./projectMemory";

const secrets = {} as never;

type Init = { method?: string; headers?: Record<string, string>; body?: string };
const posts = (): Init[] => host.transport.mock.calls
  .map(([, , init]) => init as Init | undefined)
  .filter((init): init is Init => init?.method === "POST");
const keyOf = (init: Init | undefined) => init?.headers?.["Idempotency-Key"];

beforeEach(() => {
  host.online = true;
  host.store = createProjectDataSnapshots(createMemoryLocalFirstStore(), "device");
  host.transport.mockReset();
});

describe("projectFactWriteKey", () => {
  it("is deterministic for one write and visible ASCII within the API's 128-character limit", () => {
    const body = JSON.stringify({ key: "build", content: "signed" });
    const key = projectFactWriteKey(7, "8d0c3c5e-1f7b-4d7c-9a2e-1b2c3d4e5f60", body);
    expect(key).toBe(projectFactWriteKey(7, "8d0c3c5e-1f7b-4d7c-9a2e-1b2c3d4e5f60", body));
    expect(key).toMatch(/^project-fact:7:8d0c3c5e-1f7b-4d7c-9a2e-1b2c3d4e5f60:[0-9a-f]{32}$/);
    expect(key.length).toBeLessThanOrEqual(128);
  });

  it("differs for different content, a different project and a different write id", () => {
    const a = projectFactWriteKey(7, "id-1", JSON.stringify({ key: "build", content: "one" }));
    expect(projectFactWriteKey(7, "id-1", JSON.stringify({ key: "build", content: "two" }))).not.toBe(a);
    expect(projectFactWriteKey(8, "id-1", JSON.stringify({ key: "build", content: "one" }))).not.toBe(a);
    expect(projectFactWriteKey(7, "id-2", JSON.stringify({ key: "build", content: "one" }))).not.toBe(a);
  });
});

describe("regression: rememberProjectFact sends a stable Idempotency-Key (MEM-G124)", () => {
  it("sends a key derived from the project, write id and body on the POST", async () => {
    host.transport.mockResolvedValue({ ok: true });
    expect(await rememberProjectFact(secrets, 7, "build", "The build uses a signed artifact.")).toEqual({ ok: true });
    const [post] = posts();
    expect(keyOf(post)).toMatch(/^project-fact:7:[0-9a-f-]{36}:[0-9a-f]{32}$/);
    const writeId = keyOf(post)!.split(":")[2]!;
    expect(keyOf(post)).toBe(projectFactWriteKey(7, writeId, post!.body!));
  });

  it("replays a write that failed in transit under the SAME key", async () => {
    // First attempt: the network drops, so the change is journaled for replay.
    host.transport.mockRejectedValueOnce(new TypeError("network"));
    expect(await rememberProjectFact(secrets, 7, "build", "The build uses a signed artifact.")).toEqual({ ok: true });
    // Next write flushes the journal first: the replayed POST carries the first attempt's key.
    host.transport.mockResolvedValue({ ok: true });
    await rememberProjectFact(secrets, 7, "deploy", "Deploys go through the staging gate.");
    const [failed, replayed, next] = posts();
    expect(JSON.parse(replayed!.body!)).toMatchObject({ key: "build" });
    expect(keyOf(replayed)).toBe(keyOf(failed));
    expect(keyOf(next)).not.toBe(keyOf(failed));
  });

  it("gives a different content a different key", async () => {
    host.transport.mockResolvedValue({ ok: true });
    await rememberProjectFact(secrets, 7, "build", "one");
    await rememberProjectFact(secrets, 7, "build", "two");
    const [one, two] = posts();
    expect(keyOf(one)).toBeDefined();
    expect(keyOf(two)).not.toBe(keyOf(one));
  });
});
