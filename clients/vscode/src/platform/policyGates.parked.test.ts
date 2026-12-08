import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({ l10n: { t: (m: string) => m } }));
const fetchPolicyGates = vi.fn();
vi.mock("../bfApi", () => ({
  fetchPolicyGates: (...a: unknown[]) => fetchPolicyGates(...a),
  probeEditorKey: async () => "unreachable",
}));
vi.mock("../gateway/gateway", () => ({ getApiKey: async () => "bfk_stored" }));

import { PolicyGatesUnavailableError, configurePolicyGatesPersistence, resetPolicyGatesCache, resolveRunPolicyGates } from "./policyGates";
import { PERSONAL_LOCAL_POLICY, type PolicySnapshotValue } from "./policySnapshots";

const secrets = {} as never;
const now = Date.parse("2026-01-01T00:00:00.000Z");

/** What `WorkspaceParkedError` is, structurally: the code and the recorded park. */
const parked = (reason: string) =>
  Object.assign(new Error(`workspace parked (${reason})`), { code: "workspace_parked", park: { tenantId: 7, keyTenantId: 1, reason, since: now } });

const gates = [{ id: "g", tool: "run_command", effect: "block" as const }];
const snapshot: PolicySnapshotValue = {
  ...PERSONAL_LOCAL_POLICY,
  scope: "tenant",
  gates,
  fetchedAt: "2025-12-31T00:00:00.000Z",
  validUntil: "2026-02-01T00:00:00.000Z",
  offlinePermissions: { allowOfflineRuns: true },
} as PolicySnapshotValue;

beforeEach(() => {
  fetchPolicyGates.mockReset();
  resetPolicyGatesCache();
  configurePolicyGatesPersistence({ save: async () => {}, load: async () => snapshot });
});

describe("resolveRunPolicyGates with a parked workspace", () => {
  it("regression: a valid snapshot governs when the park is unreachable, instead of refusing the run", async () => {
    fetchPolicyGates.mockRejectedValueOnce(parked("unreachable"));
    await expect(resolveRunPolicyGates(secrets, 7, now)).resolves.toEqual(gates);
  });

  it("an expired snapshot still governs while the park is unreachable (an outage)", async () => {
    configurePolicyGatesPersistence({ save: async () => {}, load: async () => ({ ...snapshot, validUntil: "2025-12-31T12:00:00.000Z" }) });
    fetchPolicyGates.mockRejectedValueOnce(parked("unreachable"));
    await expect(resolveRunPolicyGates(secrets, 7, now)).resolves.toEqual(gates);
  });

  it("an expired snapshot does NOT govern when the key may not act in the workspace (a refusal)", async () => {
    configurePolicyGatesPersistence({ save: async () => {}, load: async () => ({ ...snapshot, validUntil: "2025-12-31T12:00:00.000Z" }) });
    fetchPolicyGates.mockRejectedValueOnce(parked("editor_key_required"));
    await expect(resolveRunPolicyGates(secrets, 7, now)).rejects.toBeInstanceOf(PolicyGatesUnavailableError);
  });

  it("the refusal carries the reason-specific text of the parked error", async () => {
    configurePolicyGatesPersistence(undefined);
    fetchPolicyGates.mockRejectedValueOnce(parked("editor_key_required"));
    await expect(resolveRunPolicyGates(secrets, 7, now)).rejects.toThrow(/workspace parked \(editor_key_required\)/);
  });
});
