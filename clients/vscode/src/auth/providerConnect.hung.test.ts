import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ resolve: vi.fn(), log: vi.fn() }));

vi.mock("vscode", () => ({
  l10n: { t: (message: string) => message },
  env: { openExternal: vi.fn(async () => true) },
  Uri: { parse: (value: string) => value },
  ProgressLocation: { Notification: 15 },
  window: { showInputBox: vi.fn(), showErrorMessage: vi.fn(), showInformationMessage: vi.fn(), withProgress: vi.fn() },
}));
vi.mock("../host/hostLog", () => ({ hostLog: h.log }));
vi.mock("../gateway/gatewayRequest", () => ({ gatewayRequest: () => vi.fn() }));
vi.mock("./localProviderCredentials", () => ({
  connectedAccounts: () => ({ store: () => ({ resolve: () => h.resolve() }) }),
}));

import { ensureLocalProviderCredential } from "./providerConnect";
import { START_READ_BUDGET_MS } from "../shared/degradedRead";

const signedIn = { get: async () => "test-editor-token" } as never;

afterEach(() => {
  vi.useRealTimers();
  h.resolve.mockReset();
  h.log.mockReset();
});

describe("the workspace connection read behind a Kimi turn", () => {
  it("regression: a gateway that never answers fails the read within the budget, naming both ways out", async () => {
    vi.useFakeTimers();
    h.resolve.mockReturnValue(new Promise(() => undefined));
    const pending = ensureLocalProviderCredential(signedIn, "kimi", "Kimi", { prompt: true });
    await vi.advanceTimersByTimeAsync(START_READ_BUDGET_MS + 1);
    await expect(pending).resolves.toEqual({
      kind: "unavailable",
      detail: "BuilderForce could not be reached. Sign in to the Kimi CLI, or reconnect to BuilderForce.",
    });
    expect(h.log).toHaveBeenCalledWith(expect.stringContaining("Kimi workspace connection did not answer within 3000 ms"));
  });

  it("regression: an unreachable read (fetch failed) gives the same answer, without offering a browser sign-in", async () => {
    h.resolve.mockRejectedValue(new TypeError("fetch failed"));
    const outcome = await ensureLocalProviderCredential(signedIn, "kimi", "Kimi", { prompt: true });
    expect(outcome).toMatchObject({ kind: "unavailable" });
    expect(h.log).toHaveBeenCalledWith(expect.stringContaining("unavailable (unreachable: fetch failed)"));
  });
});
