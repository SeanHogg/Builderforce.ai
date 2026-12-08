import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
  workspace: { getConfiguration: () => ({ get: () => "https://api.example/gateway" }) },
}));
vi.mock("../gateway/gateway", () => ({ getBaseUrl: () => "https://api.example/gateway" }));
vi.mock("../sync/outboxStorage", () => ({ trackReachability: <T>(p: T) => p }));
const current = vi.hoisted(() => ({ workspace: 7 as number | undefined }));
// The token at hand acts as tenant 1 (the key's own): a parked re-scope.
vi.mock("./session", () => ({ exchangeJwt: async () => "jwt", tenantOfToken: () => 1, workspaceTenantId: () => current.workspace }));
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({ NOT_SIGNED_IN: "not_signed_in" }));

import { fetchAuthed, isWorkspaceParked, WorkspaceParkedError } from "./transport";
import { clearWorkspacePark, recordWorkspacePark } from "./workspacePark";

const realFetch = globalThis.fetch;
beforeEach(() => {
  current.workspace = 7;
  globalThis.fetch = (async () => new Response("{}")) as typeof fetch;
});
afterEach(() => {
  clearWorkspacePark();
  globalThis.fetch = realFetch;
});

const refused = () => fetchAuthed({} as never, "/api/x").catch((e: unknown) => e) as Promise<WorkspaceParkedError>;

describe("WorkspaceParkedError says why", () => {
  it("unreachable: names the workspace and the HTTP status", async () => {
    recordWorkspacePark({ tenantId: 7, keyTenantId: 1, reason: "unreachable", status: 503 });
    const error = await refused();
    expect(error.message).toBe("BuilderForce couldn't switch to workspace #7 (the server didn't answer — HTTP 503). Retrying automatically.");
    expect(error.park).toMatchObject({ reason: "unreachable", status: 503 });
  });

  it("unreachable with no status (network failure) omits the HTTP suffix", async () => {
    recordWorkspacePark({ tenantId: 7, keyTenantId: 1, reason: "unreachable" });
    expect((await refused()).message).toBe("BuilderForce couldn't switch to workspace #7 (the server didn't answer). Retrying automatically.");
  });

  it("editor_key_required: says the key acts only in its own workspace", async () => {
    recordWorkspacePark({ tenantId: 7, keyTenantId: 1, reason: "editor_key_required", status: 403 });
    expect((await refused()).message).toBe("Your editor key can only act in its own workspace (#1). Sign in again to work in workspace #7.");
  });

  it("invalid_response: says the answer was unexpected", async () => {
    recordWorkspacePark({ tenantId: 7, keyTenantId: 1, reason: "invalid_response", status: 404 });
    expect((await refused()).message).toBe("BuilderForce couldn't switch to workspace #7 (unexpected answer — HTTP 404). Retrying automatically.");
  });

  it("is raised for an unknown current workspace too, with the park attached", async () => {
    current.workspace = undefined;
    recordWorkspacePark({ tenantId: 7, keyTenantId: 1, reason: "unreachable" });
    expect((await refused()).park?.tenantId).toBe(7);
  });
});

describe("regression: the parked error keeps its identity", () => {
  it("still has code workspace_parked and is recognised, with the park recorded", async () => {
    recordWorkspacePark({ tenantId: 7, keyTenantId: 1, reason: "editor_key_required" });
    const error = await refused();
    expect(error).toBeInstanceOf(WorkspaceParkedError);
    expect(error.code).toBe("workspace_parked");
    expect(isWorkspaceParked(error)).toBe(true);
  });

  it("with no recorded park, keeps the original generic message and no park", async () => {
    const error = await refused();
    expect(error.message).toBe("The workspace you selected can't be reached right now. BuilderForce will retry automatically.");
    expect(error.park).toBeUndefined();
    expect(error.code).toBe("workspace_parked");
  });
});
