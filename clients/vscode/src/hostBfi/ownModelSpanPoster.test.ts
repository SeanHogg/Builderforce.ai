import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OwnModelSpan } from "@builderforce/model-artifact";

/**
 * The poster over the REAL transport: a span is sent as the workspace its stage started in, or is
 * refused and reported. Only the session (which token, which selection) and `fetch` are replaced.
 */
const h = vi.hoisted(() => ({
  /** The workspace selected now; the token at hand acts as it. */
  selected: 1 as number | undefined,
  /** The workspace the token acts as when it is not the selected one (a parked re-scope). */
  tokenActsAs: undefined as number | undefined,
  telemetry: true,
  /** Held so a test can switch the workspace between a post and its send. */
  secrets: async (): Promise<unknown> => ({}),
}));

vi.mock("vscode", () => ({
  l10n: { t: (m: string) => m },
  env: { get isTelemetryEnabled() { return h.telemetry; } },
  workspace: { getConfiguration: () => ({ get: () => "https://api.example" }) },
}));
vi.mock("../gateway/gateway", () => ({ getBaseUrl: () => "https://api.example" }));
vi.mock("../sync/outboxStorage", () => ({ trackReachability: <T>(p: T) => p, outboxSecrets: () => h.secrets() }));
vi.mock("../bfApi/session", () => ({
  exchangeJwt: async () => (h.selected === undefined ? undefined : `jwt-${h.selected}`),
  tenantOfToken: (token: string) => h.tokenActsAs ?? Number(token.slice("jwt-".length)),
  workspaceTenantId: () => h.selected,
}));
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({ NOT_SIGNED_IN: "not_signed_in" }));

import { createOwnModelSpanPoster, currentSpanWorkspace } from "./ownModelSpanPoster";

const SPAN = { kind: "own_model.serve", model: "tenant-art1" } as unknown as OwnModelSpan;
const sent = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response("{}"));
const report = vi.fn();
const realFetch = globalThis.fetch;

/** The bearer of each request made: which workspace received the span. */
const bearers = () => sent.mock.calls.map(([, init]) => (init!.headers as Record<string, string>).authorization);

beforeEach(() => {
  h.selected = 1;
  h.tokenActsAs = undefined;
  h.telemetry = true;
  h.secrets = async () => ({});
  sent.mockClear();
  report.mockClear();
  globalThis.fetch = sent as unknown as typeof fetch;
});
afterEach(() => { globalThis.fetch = realFetch; });

describe("createOwnModelSpanPoster", () => {
  it("sends a span as the workspace its stage started in while that one is selected", async () => {
    createOwnModelSpanPoster(report)(SPAN, currentSpanWorkspace());
    await vi.waitFor(() => expect(bearers()).toEqual(["Bearer jwt-1"]));
    expect(report).not.toHaveBeenCalled();
  });

  it("regression: a stage that ended after a switch is refused and reported, never sent to the new workspace", async () => {
    const startedIn = currentSpanWorkspace();
    h.selected = 2;
    createOwnModelSpanPoster(report)(SPAN, startedIn);
    await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(1));
    expect(report).toHaveBeenCalledWith("[own-model] own_model.serve span not sent: it was measured in workspace #1, which is not the one in use now");
    expect(sent).not.toHaveBeenCalled();
  });

  it("regression: a stage that started with no known workspace is refused and reported, though one is selected now", async () => {
    createOwnModelSpanPoster(report)(SPAN, { tenantId: undefined });
    await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(1));
    expect(report).toHaveBeenCalledWith("[own-model] own_model.serve span not sent: no workspace was known when it started");
    expect(sent).not.toHaveBeenCalled();
  });

  it("regression: a refusal while its own workspace is still in use keeps the transport's reason", async () => {
    h.tokenActsAs = 9;
    createOwnModelSpanPoster(report)(SPAN, currentSpanWorkspace());
    await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(1));
    expect(report).toHaveBeenCalledWith("[own-model] own_model.serve span not sent: The workspace you selected can't be reached right now. BuilderForce will retry automatically.");
    expect(sent).not.toHaveBeenCalled();
  });

  it("regression: a decision posted as it is made belongs to the workspace of that moment, not of the send", async () => {
    let release!: (secrets: unknown) => void;
    h.secrets = () => new Promise((resolve) => { release = resolve; });
    createOwnModelSpanPoster(report)(SPAN);
    h.selected = 2;
    release({});
    await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(1));
    expect(sent).not.toHaveBeenCalled();
  });

  it("sends nothing, and reports nothing, with telemetry off", () => {
    h.telemetry = false;
    createOwnModelSpanPoster(report)(SPAN, { tenantId: undefined });
    expect(report).not.toHaveBeenCalled();
    expect(sent).not.toHaveBeenCalled();
  });
});
