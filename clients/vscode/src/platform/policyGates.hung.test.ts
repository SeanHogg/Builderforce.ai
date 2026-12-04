import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryLocalFirstStore } from "@builderforce/local-first";

vi.mock("vscode", () => ({ l10n: { t: (m: string) => m } }));
const fetchPolicyGates = vi.fn();
const probeEditorKey = vi.fn(async (): Promise<string> => "unreachable");
vi.mock("../bfApi", () => ({
  fetchPolicyGates: (...a: unknown[]) => fetchPolicyGates(...a),
  fetchProjectShipPolicy: vi.fn(),
  probeEditorKey: () => probeEditorKey(),
}));
const getApiKey = vi.fn(async (): Promise<string | undefined> => "bfk_stored");
vi.mock("../gateway/gateway", () => ({ getApiKey: () => getApiKey() }));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));

import { PolicyGatesUnavailableError, configurePolicyGatesPersistence, resetPolicyGatesCache, resolveRunPolicyGates } from "./policyGates";
import { POLICY_SNAPSHOT_VALID_MS, createPolicyGatesPersistence, savePolicySnapshot } from "./policySnapshots";
import { START_READ_BUDGET_MS } from "../shared/degradedRead";

const secrets = {} as never;
const gates = [{ id: "g", tool: "run_command", effect: "block" as const }];
const readAt = 1_700_000_000_000;
const expiredAt = readAt + POLICY_SNAPSHOT_VALID_MS + 60_000;

const seed = async (allowOfflineRuns = true) => {
  const store = createMemoryLocalFirstStore();
  await savePolicySnapshot(store, { deviceId: "device-1", now: () => new Date(readAt) }, { scopeKey: "project:7", projectId: 7, gates, allowOfflineRuns });
  configurePolicyGatesPersistence(createPolicyGatesPersistence(store, { deviceId: "device-1" }));
};

beforeEach(() => {
  fetchPolicyGates.mockReset();
  probeEditorKey.mockReset();
  probeEditorKey.mockResolvedValue("unreachable");
  resetPolicyGatesCache();
  configurePolicyGatesPersistence(undefined);
});
afterEach(() => vi.useRealTimers());

describe("a policy read that never answers", () => {
  it("regression: a hung fetchPolicyGates with an expired, offline-permitting snapshot resolves to the snapshot's gates within the budget", async () => {
    await seed();
    vi.useFakeTimers();
    fetchPolicyGates.mockReturnValue(new Promise(() => undefined));
    const pending = resolveRunPolicyGates(secrets, 7, expiredAt);
    await vi.advanceTimersByTimeAsync(START_READ_BUDGET_MS + 1);
    await expect(pending).resolves.toEqual(gates);
  });

  it("regression: a hung read with no snapshot still fails closed, within the budget", async () => {
    configurePolicyGatesPersistence(createPolicyGatesPersistence(createMemoryLocalFirstStore(), { deviceId: "device-1" }));
    vi.useFakeTimers();
    fetchPolicyGates.mockReturnValue(new Promise(() => undefined));
    const pending = resolveRunPolicyGates(secrets, 7, readAt).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(START_READ_BUDGET_MS + 1);
    expect(await pending).toBeInstanceOf(PolicyGatesUnavailableError);
  });

  it("regression: an editor-key probe that never answers counts as unreachable, so the snapshot still governs", async () => {
    await seed();
    vi.useFakeTimers();
    fetchPolicyGates.mockResolvedValue(undefined);
    probeEditorKey.mockReturnValue(new Promise(() => undefined));
    const pending = resolveRunPolicyGates(secrets, 7, expiredAt);
    await vi.advanceTimersByTimeAsync(START_READ_BUDGET_MS + 1);
    await expect(pending).resolves.toEqual(gates);
  });
});
