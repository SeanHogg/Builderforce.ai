import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The connected-provider list never answers [] for a read that failed, and the connections command
 * tells the person what went wrong instead of offering to add accounts that are already connected.
 */
const stubs = vi.hoisted(() => ({ authed: vi.fn(), showError: vi.fn(), showQuickPick: vi.fn() }));

vi.mock("vscode", () => ({
  l10n: { t: (text: string, ...args: unknown[]) => text.replace(/\{(\d)\}/g, (_m, i: string) => String(args[Number(i)])) },
  window: { showErrorMessage: stubs.showError, showQuickPick: stubs.showQuickPick },
}));
vi.mock("./transport", () => ({ authed: stubs.authed }));
vi.mock("./workspace", () => ({ getCurrentWorkspace: async () => undefined }));
vi.mock("../bfApi", async () => ({ ...(await import("./byoProviders")), activeWorkspaceRole: async () => undefined }));
vi.mock("../gateway/gatewayRequest", () => ({ gatewayRequest: vi.fn() }));
vi.mock("../auth/providerConnect", () => ({ connectProviderInteractively: vi.fn(), editorAccounts: vi.fn() }));
vi.mock("../auth/localAccountTest", () => ({ testAccountFromEditor: vi.fn() }));

import { manageByoConnections } from "../auth/byoConnections";
import { listByoProviders } from "./byoProviders";
import { roleRefusalError } from "./roleRefusal";

const secrets = {} as never;
const refusal = (requiredRole: string) => roleRefusalError(403, { error: "refused", code: "role_required", details: { requiredRole } })!;

beforeEach(() => { vi.resetAllMocks(); });

describe("listByoProviders", () => {
  it("answers [] when the tenant has no providers", async () => {
    stubs.authed.mockResolvedValueOnce({ providers: [], details: [] });
    await expect(listByoProviders(secrets)).resolves.toEqual([]);
  });

  it("regression: a failed read reaches the caller as it was thrown, never []", async () => {
    const down = Object.assign(new Error("HTTP 503"), { status: 503 });
    stubs.authed.mockRejectedValueOnce(down);
    await expect(listByoProviders(secrets)).rejects.toBe(down);
  });

  it("regression: signed out, or an answer with no list, throws, never []", async () => {
    stubs.authed.mockResolvedValueOnce(undefined);
    await expect(listByoProviders(secrets)).rejects.toThrow("You're not signed in to BuilderForce.");
    stubs.authed.mockResolvedValueOnce({ providers: ["openai"] });
    await expect(listByoProviders(secrets)).rejects.toThrow("no provider list");
  });
});

describe("manageByoConnections over the real list", () => {
  it("regression: a Manager-role refusal is told in the manager sentence, and no picker opens", async () => {
    stubs.authed.mockRejectedValueOnce(refusal("manager"));
    await manageByoConnections(secrets);
    expect(stubs.showError).toHaveBeenCalledWith("BuilderForce: only a workspace manager or owner can manage connections.");
    expect(stubs.showQuickPick).not.toHaveBeenCalled();
  });

  it("regression: another role's refusal, a 403 that is no role refusal and an outage each keep their own words", async () => {
    for (const [error, said] of [
      [refusal("owner"), "Requires Owner role"],
      [Object.assign(new Error("key not allowed"), { status: 403 }), "key not allowed"],
      [new Error("fetch failed"), "fetch failed"],
    ] as const) {
      stubs.authed.mockRejectedValueOnce(error);
      await manageByoConnections(secrets);
      expect(stubs.showError).toHaveBeenLastCalledWith(`BuilderForce: could not load connections (${said}).`);
    }
    expect(stubs.showQuickPick).not.toHaveBeenCalled();
  });

  it("regression: the list is read once, and a connected provider is not offered as one to add", async () => {
    stubs.authed.mockResolvedValue({ details: [{ provider: "openai" }] });
    stubs.showQuickPick.mockResolvedValueOnce({ id: "__add__" }).mockResolvedValueOnce(undefined);
    await manageByoConnections(secrets);
    expect(stubs.authed).toHaveBeenCalledTimes(1);
    const offered = (stubs.showQuickPick.mock.calls[1]![0] as Array<{ id: string }>).map((p) => p.id);
    expect(offered).toContain("anthropic");
    expect(offered).not.toContain("openai");
  });
});
