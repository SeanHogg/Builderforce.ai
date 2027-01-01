import { beforeEach, describe, expect, it, vi } from "vitest";

/** Connecting a plan tells a person below Manager the same sentence as the Connections page (`connectionsPlace.test.ts`). */
const stubs = vi.hoisted(() => ({ request: vi.fn(), showError: vi.fn(), openExternal: vi.fn() }));

vi.mock("vscode", () => ({
  l10n: { t: (text: string, ...args: unknown[]) => text.replace(/\{(\d)\}/g, (_m, i: string) => String(args[Number(i)])) },
  window: { showErrorMessage: stubs.showError },
  env: { openExternal: stubs.openExternal },
}));
vi.mock("../gateway/gateway", () => ({ getApiKey: async () => "key" }));
vi.mock("../gateway/gatewayRequest", () => ({ gatewayRequest: () => stubs.request }));
vi.mock("./localProviderCredentials", () => ({ connectedAccounts: vi.fn() }));

import { connectProviderInteractively } from "./providerConnect";

const SENTENCE = "BuilderForce: only a workspace manager or owner can manage connections.";
const body = { error: "refused", code: "role_required", details: { requiredRole: "manager" } };
const secrets = {} as never;

beforeEach(() => { vi.resetAllMocks(); });

describe("a connection change that requires the Manager role", () => {
  it("regression: starting a subscription sign-in says so, and no browser opens", async () => {
    stubs.request.mockResolvedValue({ status: 403, body });
    await expect(connectProviderInteractively(secrets, "kimi", "Kimi")).resolves.toBe(false);
    expect(stubs.openExternal).not.toHaveBeenCalled();
    expect(stubs.showError.mock.calls).toEqual([[SENTENCE]]);
  });
});
