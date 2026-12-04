import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryLocalFirstStore } from "@builderforce/local-first";

vi.mock("vscode", () => ({ l10n: { t: (m: string) => m } }));
const fetchPolicyGates = vi.fn();
// What `probeEditorKey` says of the stored key when a signed-in read comes back empty.
const probeEditorKey = vi.fn(async (): Promise<string> => "unreachable");
vi.mock("../bfApi", () => ({
  fetchPolicyGates: (...a: unknown[]) => fetchPolicyGates(...a),
  probeEditorKey: () => probeEditorKey(),
}));
// "Signed in" = an editor key is stored. Default: signed out (no key).
const getApiKey = vi.fn(async (): Promise<string | undefined> => undefined);
vi.mock("../gateway/gateway", () => ({ getApiKey: () => getApiKey() }));

import { POLICY_GATES_FRESH_MS, POLICY_GATES_STALE_MS, PolicyGatesUnavailableError, configurePolicyGatesPersistence, configurePolicyGatesReporter, resetPolicyGatesCache, resolveRunPolicyGates } from "./policyGates";
import { POLICY_SNAPSHOT_VALID_MS, createPolicyGatesPersistence, loadPolicySnapshot, savePolicySnapshot, snapshotPermitsOfflineRun } from "./policySnapshots";

const secrets = {} as never;

beforeEach(() => {
  fetchPolicyGates.mockReset();
  probeEditorKey.mockReset();
  probeEditorKey.mockResolvedValue("unreachable");
  getApiKey.mockReset();
  getApiKey.mockResolvedValue(undefined);
  resetPolicyGatesCache();
  configurePolicyGatesPersistence(undefined);
});

/**
 * GAP A2 — the one resolver both editor surfaces use. Signed out ⇒ no tenant, so no
 * policy; a readable policy ⇒ its gates; an unreadable one ⇒ refuse (fail-closed,
 * the same rule `RuntimeService.withPolicyGates` applies to cloud dispatch).
 */
describe("resolveRunPolicyGates", () => {
  it("returns the tenant's effective gates for the run's project", async () => {
    const gates = [{ id: "g", tool: "run_command", effect: "block" as const }];
    fetchPolicyGates.mockResolvedValueOnce(gates);
    await expect(resolveRunPolicyGates(secrets, 7)).resolves.toEqual(gates);
    expect(fetchPolicyGates).toHaveBeenCalledWith(secrets, 7);
  });

  it("yields no gates when signed out (no tenant policy applies)", async () => {
    fetchPolicyGates.mockResolvedValueOnce(undefined);
    await expect(resolveRunPolicyGates(secrets, undefined)).resolves.toEqual([]);
  });

  it("fails closed when the policy cannot be read", async () => {
    fetchPolicyGates.mockRejectedValueOnce(new Error("HTTP 503"));
    await expect(resolveRunPolicyGates(secrets, 1)).rejects.toBeInstanceOf(PolicyGatesUnavailableError);
  });
});

/**
 * A turn starts every few seconds and gates change every few days: one read answers
 * the next minute of turns, and a read that FAILS falls back to the last-known policy
 * for ten minutes rather than refusing a turn over a network blip. A project that has
 * never been read still fails closed — there is nothing to hold it to.
 */
describe("resolveRunPolicyGates cache", () => {
  const gates = [{ id: "g", tool: "run_command", effect: "block" as const }];

  it("serves a fresh read from cache without a second round-trip", async () => {
    fetchPolicyGates.mockResolvedValueOnce(gates);
    await resolveRunPolicyGates(secrets, 7, 1_000);
    await expect(resolveRunPolicyGates(secrets, 7, 1_000 + POLICY_GATES_FRESH_MS - 1)).resolves.toEqual(gates);
    expect(fetchPolicyGates).toHaveBeenCalledTimes(1);
  });

  it("re-reads once the fresh window has passed", async () => {
    fetchPolicyGates.mockResolvedValueOnce(gates).mockResolvedValueOnce([]);
    await resolveRunPolicyGates(secrets, 7, 1_000);
    await expect(resolveRunPolicyGates(secrets, 7, 1_000 + POLICY_GATES_FRESH_MS)).resolves.toEqual([]);
    expect(fetchPolicyGates).toHaveBeenCalledTimes(2);
  });

  it("holds the last-known policy when a re-read fails inside the stale window", async () => {
    fetchPolicyGates.mockResolvedValueOnce(gates).mockRejectedValueOnce(new Error("offline"));
    await resolveRunPolicyGates(secrets, 7, 1_000);
    await expect(resolveRunPolicyGates(secrets, 7, 1_000 + POLICY_GATES_FRESH_MS)).resolves.toEqual(gates);
  });

  it("fails closed again once the stale window has passed", async () => {
    fetchPolicyGates.mockResolvedValueOnce(gates).mockRejectedValueOnce(new Error("offline"));
    await resolveRunPolicyGates(secrets, 7, 1_000);
    await expect(resolveRunPolicyGates(secrets, 7, 1_000 + POLICY_GATES_STALE_MS)).rejects.toBeInstanceOf(PolicyGatesUnavailableError);
  });

  it("caches per project, so another project's read does not answer this one", async () => {
    fetchPolicyGates.mockResolvedValueOnce(gates).mockResolvedValueOnce([]);
    await resolveRunPolicyGates(secrets, 7, 1_000);
    await expect(resolveRunPolicyGates(secrets, 8, 1_000)).resolves.toEqual([]);
    expect(fetchPolicyGates).toHaveBeenCalledTimes(2);
  });
});

/**
 * G09 — signing out clears the in-memory cache. A previously managed project must
 * still be governed by its durable snapshot, not refused for having no memory left.
 */
describe("resolveRunPolicyGates snapshot survives sign-out", () => {
  const gates = [{ id: "g", tool: "run_command", effect: "block" as const }];
  const readAt = 1_700_000_000_000;

  it("permits an offline run from the durable snapshot after the in-memory cache is cleared", async () => {
    const store = createMemoryLocalFirstStore();
    configurePolicyGatesPersistence(createPolicyGatesPersistence(store, {
      deviceId: "device-1",
      now: () => new Date(readAt),
    }));
    fetchPolicyGates.mockResolvedValueOnce(gates);
    await expect(resolveRunPolicyGates(secrets, 7, readAt)).resolves.toEqual(gates);

    resetPolicyGatesCache();
    const held = await loadPolicySnapshot(store, "project:7");
    expect(held?.payload.gates).toEqual(gates);
    expect(snapshotPermitsOfflineRun(held!.payload, new Date(readAt + POLICY_GATES_STALE_MS))).toBe(true);

    fetchPolicyGates.mockRejectedValueOnce(new Error("offline"));
    await expect(resolveRunPolicyGates(secrets, 7, readAt + POLICY_GATES_STALE_MS)).resolves.toEqual(gates);
  });

  it("still fails closed when sign-out cleared the cache and no snapshot was saved", async () => {
    configurePolicyGatesPersistence(createPolicyGatesPersistence(createMemoryLocalFirstStore(), { deviceId: "device-1" }));
    fetchPolicyGates.mockRejectedValueOnce(new Error("offline"));
    await expect(resolveRunPolicyGates(secrets, 7, readAt)).rejects.toBeInstanceOf(PolicyGatesUnavailableError);
  });
});

/**
 * `fetchPolicyGates` answers `undefined` for BOTH "signed out" and "the key→JWT exchange got a
 * 503". The outage must not be read as an empty policy: it must neither ungate the run nor
 * overwrite the tenant's recorded snapshot with `[]`.
 */
describe("resolveRunPolicyGates outage vs signed out", () => {
  const gates = [{ id: "g", tool: "run_command", effect: "block" as const }];
  const readAt = 1_700_000_000_000;
  const persistedStore = () => {
    const store = createMemoryLocalFirstStore();
    configurePolicyGatesPersistence(createPolicyGatesPersistence(store, { deviceId: "device-1", now: () => new Date(readAt) }));
    return store;
  };

  it("regression: signed in + unreadable platform + valid snapshot ⇒ snapshot gates, snapshot not overwritten", async () => {
    const store = persistedStore();
    getApiKey.mockResolvedValue("bfk_stored");
    fetchPolicyGates.mockResolvedValueOnce(gates);
    await resolveRunPolicyGates(secrets, 7, readAt);
    resetPolicyGatesCache();

    fetchPolicyGates.mockResolvedValueOnce(undefined);
    await expect(resolveRunPolicyGates(secrets, 7, readAt + POLICY_GATES_FRESH_MS)).resolves.toEqual(gates);
    expect((await loadPolicySnapshot(store, "project:7"))?.payload.gates).toEqual(gates);
  });

  it("regression: signed in + unreadable platform + no snapshot ⇒ PolicyGatesUnavailableError", async () => {
    persistedStore();
    getApiKey.mockResolvedValue("bfk_stored");
    fetchPolicyGates.mockResolvedValueOnce(undefined);
    await expect(resolveRunPolicyGates(secrets, 7, readAt)).rejects.toBeInstanceOf(PolicyGatesUnavailableError);
  });

  it("regression: a REFUSED editor key says so (sign in again); an unreachable platform keeps the generic reason", async () => {
    persistedStore();
    getApiKey.mockResolvedValue("bfk_stored");
    fetchPolicyGates.mockResolvedValue(undefined);

    probeEditorKey.mockResolvedValue("rejected");
    const refused = await resolveRunPolicyGates(secrets, 7, readAt).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(PolicyGatesUnavailableError);
    expect((refused as Error).message).toContain("refused your editor key");
    expect((refused as Error).message).toContain("Sign in again");

    probeEditorKey.mockResolvedValue("unreachable");
    const down = await resolveRunPolicyGates(secrets, 8, readAt).catch((e: unknown) => e);
    expect((down as Error).message).toContain("the platform returned no session");
  });

  it("regression: signed out ⇒ [] and nothing cached or persisted", async () => {
    const store = persistedStore();
    fetchPolicyGates.mockResolvedValue(undefined);
    await expect(resolveRunPolicyGates(secrets, 7, readAt)).resolves.toEqual([]);
    expect(await loadPolicySnapshot(store, "project:7")).toBeUndefined();
    await resolveRunPolicyGates(secrets, 7, readAt + 1);
    expect(fetchPolicyGates).toHaveBeenCalledTimes(2); // no cache entry answered the second turn
  });
});

describe("activation wires policy snapshot persistence", () => {
  it("calls configurePolicyGatesPersistence from activate", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(join(here, "..", "extension.ts"), "utf8");
    const activate = source.slice(source.indexOf("export function activate"));
    expect(activate).toMatch(/configurePolicyGatesPersistence\(\s*createPolicyGatesPersistence\(/);
  });
});

/**
 * Offline must not stop the editor: past the 24 h validity window a snapshot still governs when the
 * platform is UNREACHABLE (nothing newer can be enforced), but not when it REFUSED the key.
 */
describe("resolveRunPolicyGates expired snapshot, by failure kind", () => {
  const gates = [{ id: "g", tool: "run_command", effect: "block" as const }];
  const readAt = 1_700_000_000_000;
  const expiredAt = readAt + POLICY_SNAPSHOT_VALID_MS + 60_000;
  const seed = async (allowOfflineRuns = true) => {
    const store = createMemoryLocalFirstStore();
    await savePolicySnapshot(store, { deviceId: "device-1", now: () => new Date(readAt) }, { scopeKey: "project:7", projectId: 7, gates, allowOfflineRuns });
    const port = createPolicyGatesPersistence(store, { deviceId: "device-1" });
    configurePolicyGatesPersistence(port);
    return store;
  };

  it("regression: an expired (>24 h) snapshot governs the run when the read fails with TypeError('fetch failed')", async () => {
    await seed();
    const report = vi.fn();
    configurePolicyGatesReporter(report);
    fetchPolicyGates.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(resolveRunPolicyGates(secrets, 7, expiredAt)).resolves.toEqual(gates);
    expect(report).toHaveBeenCalledWith(expect.stringContaining(new Date(readAt).toISOString()));
    configurePolicyGatesReporter(undefined);
  });

  it("regression: an expired snapshot does NOT govern when the key is rejected (fails closed)", async () => {
    await seed();
    getApiKey.mockResolvedValue("bfk_stored");
    probeEditorKey.mockResolvedValue("rejected");
    fetchPolicyGates.mockResolvedValueOnce(undefined);
    await expect(resolveRunPolicyGates(secrets, 7, expiredAt)).rejects.toBeInstanceOf(PolicyGatesUnavailableError);
  });

  it("regression: an expired snapshot does NOT govern on HTTP 403", async () => {
    await seed();
    fetchPolicyGates.mockRejectedValueOnce(Object.assign(new Error("HTTP 403"), { status: 403 }));
    await expect(resolveRunPolicyGates(secrets, 7, expiredAt)).rejects.toBeInstanceOf(PolicyGatesUnavailableError);
  });

  it("regression: an expired snapshot with allowOfflineRuns=false fails closed even when unreachable", async () => {
    await seed(false);
    fetchPolicyGates.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(resolveRunPolicyGates(secrets, 7, expiredAt)).rejects.toBeInstanceOf(PolicyGatesUnavailableError);
  });

  it("regression: no snapshot + unreachable fails closed and says to connect once", async () => {
    configurePolicyGatesPersistence(createPolicyGatesPersistence(createMemoryLocalFirstStore(), { deviceId: "device-1" }));
    fetchPolicyGates.mockRejectedValueOnce(new TypeError("fetch failed"));
    const error = await resolveRunPolicyGates(secrets, 7, readAt).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PolicyGatesUnavailableError);
    expect((error as Error).message).toContain("could not be reached");
    expect((error as Error).message).toContain("never been saved on this machine");
    expect((error as Error).message).toContain("Connect once");
  });
});
