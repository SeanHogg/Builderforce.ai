import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A role refusal (`403 { code: "role_required", details: { requiredRole } }`) is told through
 * vscode.l10n as "Requires Developer / Manager / Owner role" — the web's wording — wherever the
 * extension turns a non-2xx answer into an error. Every other answer keeps what it threw before.
 */

vi.mock("vscode", () => ({
  l10n: { t: (m: string) => `l10n:${m}` },
  workspace: { getConfiguration: () => ({ get: () => "https://api.example/gateway" }) },
}));
vi.mock("../gateway/gateway", () => ({ getBaseUrl: () => "https://api.example/gateway" }));
vi.mock("../sync/outboxStorage", () => ({ trackReachability: <T>(p: T) => p }));
vi.mock("./session", () => ({ exchangeJwt: vi.fn(async () => "jwt"), tenantOfToken: () => 1, workspaceTenantId: () => 1 }));
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({ NOT_SIGNED_IN: "not_signed_in" }));

import { roleRefusalError } from "./roleRefusal";
import { authed } from "./transport";

const SERVER_TEXT = "Requires at least 'developer' role, caller has 'viewer'";
const ROLE_BODY = { error: SERVER_TEXT, code: "role_required", details: { requiredRole: "developer" } };

describe("roleRefusalError", () => {
  it("regression: a Developer-role 403 is the localized sentence, keeping status, code and the server's words as cause", () => {
    const error = roleRefusalError(403, ROLE_BODY) as Error & { status: number; code: string };
    expect(error.message).toBe("l10n:Requires Developer role");
    expect(error.status).toBe(403);
    expect(error.code).toBe("role_required");
    expect((error.cause as Error).message).toBe(SERVER_TEXT);
  });

  it("regression: the raw body text is read the same as the parsed body", () => {
    expect(roleRefusalError(403, JSON.stringify(ROLE_BODY))?.message).toBe("l10n:Requires Developer role");
  });

  it("regression: a Manager-role 403 is the localized Manager sentence, not the Developer one", () => {
    const error = roleRefusalError(403, { error: "manager role required", code: "role_required", details: { requiredRole: "manager" } }) as Error & { status: number; code: string };
    expect(error.message).toBe("l10n:Requires Manager role");
    expect(error.status).toBe(403);
    expect(error.code).toBe("role_required");
    expect((error.cause as Error).message).toBe("manager role required");
  });

  it("regression: an Owner-role 403 is the localized Owner sentence", () => {
    expect(roleRefusalError(403, { error: "x", code: "role_required", details: { requiredRole: "owner" } })?.message).toBe("l10n:Requires Owner role");
  });

  it("regression: any other 403, a role code naming no role, a non-JSON body and a 500 are not role refusals", () => {
    expect(roleRefusalError(403, { error: "Forbidden" })).toBeNull();
    expect(roleRefusalError(403, { error: "x", code: "role_required" })).toBeNull();
    expect(roleRefusalError(403, "<html>Forbidden</html>")).toBeNull();
    expect(roleRefusalError(403, "")).toBeNull();
    expect(roleRefusalError(500, ROLE_BODY)).toBeNull();
  });
});

describe("authed — the central throw", () => {
  const realFetch = globalThis.fetch;
  let answer: Response;
  beforeEach(() => { globalThis.fetch = (async () => answer) as typeof fetch; });
  afterEach(() => { globalThis.fetch = realFetch; });

  it("regression: a Developer-role 403 throws the localized role sentence with its status", async () => {
    answer = new Response(JSON.stringify(ROLE_BODY), { status: 403 });
    const error = await authed({} as never, "/api/ide/projects/4/commit", { method: "POST" }).catch((e: unknown) => e);
    expect((error as Error).message).toBe("l10n:Requires Developer role");
    expect((error as { status?: number }).status).toBe(403);
  });

  it("regression: another 403 throws what it always threw", async () => {
    answer = new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    const error = await authed({} as never, "/api/x").catch((e: unknown) => e);
    expect((error as Error).message).toMatch(/^\/api\/x → HTTP 403 /);
    expect((error as { status?: number }).status).toBe(403);
  });
});
