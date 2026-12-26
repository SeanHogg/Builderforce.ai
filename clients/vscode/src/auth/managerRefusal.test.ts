import { beforeEach, describe, expect, it, vi } from "vitest";

/** Every connection change the editor makes tells a person below Manager the same sentence. */
const stubs = vi.hoisted(() => ({
  request: vi.fn(), role: vi.fn(), listByo: vi.fn(), setKey: vi.fn(), remove: vi.fn(),
  showError: vi.fn(), showInfo: vi.fn(), showWarning: vi.fn(), showInput: vi.fn(), showQuickPick: vi.fn(), openExternal: vi.fn(),
}));

vi.mock("vscode", () => ({
  l10n: { t: (text: string, ...args: unknown[]) => text.replace(/\{(\d)\}/g, (_m, i: string) => String(args[Number(i)])) },
  window: {
    showErrorMessage: stubs.showError, showInformationMessage: stubs.showInfo, showWarningMessage: stubs.showWarning,
    showInputBox: stubs.showInput, showQuickPick: stubs.showQuickPick,
  },
  env: { openExternal: stubs.openExternal },
}));
vi.mock("../bfApi", () => ({
  listByoProviders: stubs.listByo, setByoProviderKey: stubs.setKey, removeByoProvider: stubs.remove, activeWorkspaceRole: stubs.role,
}));
vi.mock("../gateway/gateway", () => ({ getApiKey: async () => "key" }));
vi.mock("../gateway/gatewayRequest", () => ({ gatewayRequest: () => stubs.request }));
vi.mock("./localProviderCredentials", () => ({ connectedAccounts: vi.fn() }));
vi.mock("./localAccountTest", () => ({ testAccountFromEditor: vi.fn() }));

import { roleRefusalError } from "../bfApi/roleRefusal";
import { manageByoConnections } from "./byoConnections";
import { connectProviderInteractively } from "./providerConnect";

const SENTENCE = "BuilderForce: only a workspace manager or owner can manage connections.";
const body = { error: "refused", code: "role_required", details: { requiredRole: "manager" } };
const secrets = {} as never;
const connected = { id: "google", label: "google", authType: "api_key", isConnected: true, hasApiKey: true, hasOauth: false };

beforeEach(() => { vi.resetAllMocks(); });

describe("a connection change that requires the Manager role", () => {
  it("regression: saving a key says so", async () => {
    stubs.listByo.mockResolvedValue([]);
    stubs.showQuickPick.mockResolvedValueOnce({ id: "__add__" }).mockResolvedValueOnce({ id: "google", supportsOAuth: false });
    stubs.showInput.mockResolvedValue("AIza-test");
    stubs.setKey.mockRejectedValue(roleRefusalError(403, body));
    await manageByoConnections(secrets);
    expect(stubs.setKey).toHaveBeenCalledOnce();
    expect(stubs.showError.mock.calls).toEqual([[SENTENCE]]);
  });

  it("regression: disconnecting says so", async () => {
    stubs.listByo.mockResolvedValue([connected]);
    stubs.showQuickPick.mockResolvedValueOnce({ id: "google" }).mockResolvedValueOnce({ action: "remove" });
    stubs.showWarning.mockResolvedValue("Disconnect");
    stubs.remove.mockRejectedValue(roleRefusalError(403, body));
    await manageByoConnections(secrets);
    expect(stubs.showError.mock.calls).toEqual([[SENTENCE]]);
  });

  it("regression: starting a subscription sign-in says so, and no browser opens", async () => {
    stubs.request.mockResolvedValue({ status: 403, body });
    await expect(connectProviderInteractively(secrets, "kimi", "Kimi")).resolves.toBe(false);
    expect(stubs.openExternal).not.toHaveBeenCalled();
    expect(stubs.showError.mock.calls).toEqual([[SENTENCE]]);
  });

  it("regression: a role known to be below Manager is told before a key or a provider is asked for", async () => {
    stubs.role.mockResolvedValue("developer");
    stubs.listByo.mockResolvedValue([]);
    stubs.showQuickPick.mockResolvedValueOnce({ id: "__add__" });
    await manageByoConnections(secrets);
    expect(stubs.showQuickPick).toHaveBeenCalledOnce();
    expect(stubs.showQuickPick.mock.calls[0]![0][0].description).toBe("Requires Manager role");
    expect(stubs.showInput).not.toHaveBeenCalled();
    expect(stubs.showError.mock.calls).toEqual([[SENTENCE]]);
  });

  it("regression: reconnect and disconnect are refused the same way, before anything is asked", async () => {
    stubs.role.mockResolvedValue("viewer");
    stubs.listByo.mockResolvedValue([connected]);
    for (const action of ["reconnect", "remove"]) {
      stubs.showQuickPick.mockResolvedValueOnce({ id: "google" }).mockResolvedValueOnce({ action });
      await manageByoConnections(secrets);
      expect(stubs.showError).toHaveBeenLastCalledWith(SENTENCE);
    }
    expect(stubs.showInput).not.toHaveBeenCalled();
    expect(stubs.showWarning).not.toHaveBeenCalled();
  });

  it("regression: a role below Developer is told why Test is not run, and nothing is called", async () => {
    stubs.role.mockResolvedValue("contributor");
    stubs.listByo.mockResolvedValue([connected]);
    stubs.showQuickPick.mockResolvedValueOnce({ id: "google" }).mockResolvedValueOnce({ action: "test" });
    await manageByoConnections(secrets);
    expect(stubs.showQuickPick.mock.calls[1]![0][0].description).toBe("Requires Developer role");
    expect(stubs.showError.mock.calls).toEqual([["BuilderForce: Requires Developer role"]]);
    expect(stubs.request).not.toHaveBeenCalled();
  });

  it("regression: a Test the server refused is worded here, not in the server's English", async () => {
    stubs.listByo.mockResolvedValue([connected]);
    for (const [answer, said] of [
      [{ status: 429, body: { error: "wait", code: "connection_test_cooldown" } }, "This connection was tested a moment ago. Try again in a few seconds."],
      [{ status: 403, body: { ...body, details: { requiredRole: "developer" } } }, "Requires Developer role"],
    ] as const) {
      stubs.showQuickPick.mockResolvedValueOnce({ id: "google" }).mockResolvedValueOnce({ action: "test" });
      stubs.request.mockResolvedValueOnce(answer);
      await manageByoConnections(secrets);
      expect(stubs.showWarning).toHaveBeenLastCalledWith(`BuilderForce: ${said}`);
    }
  });

  it("another failure keeps its own words", async () => {
    stubs.listByo.mockResolvedValue([connected]);
    stubs.showQuickPick.mockResolvedValueOnce({ id: "google" }).mockResolvedValueOnce({ action: "remove" });
    stubs.showWarning.mockResolvedValue("Disconnect");
    stubs.remove.mockRejectedValue(new Error("fetch failed"));
    await manageByoConnections(secrets);
    expect(String(stubs.showError.mock.calls[0]?.[0])).toContain("(fetch failed)");
  });
});
