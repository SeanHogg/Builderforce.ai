import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A 403 is recognised by the error's `status`, never by its message: a role refusal's message is a
 * localized sentence naming no status. Held here for the helper and for the two surfaces that word
 * a 403 themselves and have no test file of their own (`mcpServers.test.ts` holds the third).
 */
const stubs = vi.hoisted(() => ({ showError: vi.fn(), listByo: vi.fn() }));

vi.mock("vscode", () => ({
  l10n: { t: (text: string) => text },
  window: {
    showErrorMessage: stubs.showError,
    withProgress: async (_options: unknown, work: () => Promise<unknown>) => work(),
  },
  ProgressLocation: { Notification: 15 },
  EventEmitter: class { event = () => undefined; fire() { /* no listener */ } },
}));
vi.mock("../bfApi", () => ({ listByoProviders: stubs.listByo, listSystemAudits: async () => [], getProjectDiagnostics: async () => undefined }));
vi.mock("../auth/providerConnect", () => ({ connectProviderInteractively: vi.fn(), editorAccounts: vi.fn() }));
vi.mock("../auth/localAccountTest", () => ({ testAccountFromEditor: vi.fn() }));
vi.mock("../auth/auth", () => ({ appUrl: () => "https://app.example" }));
vi.mock("../panels/visualizationPanel", () => ({ VisualizationPanel: {} }));
vi.mock("../gateway/gateway", () => ({ SECRET_KEY: "k" }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => ({ id: 4 }), onProjectChange: () => ({ dispose() { /* nothing held */ } }) }));

import { manageByoConnections } from "../auth/byoConnections";
import { roleRefusalError } from "../bfApi/roleRefusal";
import { DiagnosticsController, type DiagnosticRow } from "../diagnostics/diagnostics";
import { isForbidden } from "./httpStatus";

const refusal = (requiredRole: string) => roleRefusalError(403, { error: "refused", code: "role_required", details: { requiredRole } })!;

beforeEach(() => { vi.clearAllMocks(); });

describe("isForbidden", () => {
  it("regression: a real role refusal is forbidden, though its message names no status", () => {
    expect(refusal("owner").message).toBe("Requires Owner role");
    expect(isForbidden(refusal("owner"))).toBe(true);
  });

  it("is false for another status, a message that only mentions 403, and a value that is no error", () => {
    expect(isForbidden(Object.assign(new Error("x"), { status: 500 }))).toBe(false);
    expect(isForbidden(new Error("HTTP 403"))).toBe(false);
    for (const value of [null, undefined, "403", 403]) expect(isForbidden(value)).toBe(false);
  });
});

describe("the surfaces that word a 403 themselves", () => {
  it("regression: a non-manager refused the provider list reads the manager sentence", async () => {
    stubs.listByo.mockRejectedValueOnce(refusal("manager"));
    await manageByoConnections({} as never);
    expect(stubs.showError).toHaveBeenCalledWith("BuilderForce: only a workspace manager or owner can manage connections.");
  });

  it("regression: a non-manager refused a diagnostic reads the manager sentence", async () => {
    const run = vi.fn().mockRejectedValue(refusal("manager"));
    const controller = new DiagnosticsController({ secrets: { get: async () => undefined } } as never, { run } as never);
    await controller.run({ auditId: "soc2", name: "SOC 2" } as DiagnosticRow);
    expect(stubs.showError).toHaveBeenCalledWith("BuilderForce: You need a manager role to run diagnostics.");
  });
});
