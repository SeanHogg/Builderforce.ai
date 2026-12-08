import { describe, expect, it, vi } from "vitest";

// A formatting l10n: `{n}` placeholders are filled in, as the real one does.
vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
}));

import { initFramePark, workspaceParkInit, workspaceParkMessage } from "./workspaceParkMessage";

const park = (over: Partial<Parameters<typeof workspaceParkMessage>[0]> = {}) =>
  ({ tenantId: 7, keyTenantId: 1, reason: "unreachable" as const, since: 1_000, ...over });

describe("workspaceParkMessage", () => {
  it("unreachable names the workspace and the status when one was received", () => {
    expect(workspaceParkMessage(park({ status: 503 }))).toBe(
      "BuilderForce couldn't switch to workspace #7 (the server didn't answer — HTTP 503). Retrying automatically.",
    );
  });
  it("unreachable without a status has no HTTP suffix", () => {
    expect(workspaceParkMessage(park())).toBe("BuilderForce couldn't switch to workspace #7 (the server didn't answer). Retrying automatically.");
  });
  it("editor_key_required names the key's workspace and the one to sign in for", () => {
    expect(workspaceParkMessage(park({ reason: "editor_key_required", status: 403 }))).toBe(
      "Your editor key can only act in its own workspace (#1). Sign in again to work in workspace #7.",
    );
  });
  it("regression: sign_in_required asks for a sign-in and never says it is retrying automatically", () => {
    const message = workspaceParkMessage(park({ reason: "sign_in_required", status: 401 }));
    expect(message).toBe("Your BuilderForce session expired, so workspace #7 can't be reached — HTTP 401. Sign in again to continue.");
    expect(message).not.toContain("Retrying automatically");
  });
  it("invalid_response says the answer was unexpected", () => {
    expect(workspaceParkMessage(park({ reason: "invalid_response", status: 404 }))).toBe(
      "BuilderForce couldn't switch to workspace #7 (unexpected answer — HTTP 404). Retrying automatically.",
    );
  });
});

describe("the init frame fragment", () => {
  it("carries the reason, both tenants, the text and the action label", () => {
    expect(workspaceParkInit(park({ status: 503 }))).toEqual({
      reason: "unreachable",
      tenantId: 7,
      keyTenantId: 1,
      status: 503,
      since: 1_000,
      message: workspaceParkMessage(park({ status: 503 })),
      useWorkspaceLabel: "Use workspace #1",
    });
  });
  it("regression: no park adds nothing to the frame", () => {
    expect(initFramePark(undefined)).toEqual({});
    expect(initFramePark(park())).toHaveProperty("workspacePark.reason", "unreachable");
  });
});
