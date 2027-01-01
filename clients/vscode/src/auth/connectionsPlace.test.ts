import { beforeEach, describe, expect, it, vi } from "vitest";

/** The Connections page's host side: what it stores and where, what it says when it cannot, and that a key never comes back out. */
const stubs = vi.hoisted(() => ({
  listByo: vi.fn(), role: vi.fn(), setKey: vi.fn(), removeByo: vi.fn(), request: vi.fn(), testHere: vi.fn(), resolve: vi.fn(),
  confirm: vi.fn(), openExternal: vi.fn(), terminal: vi.fn(), sendText: vi.fn(), fetch: vi.fn(),
}));
vi.mock("vscode", () => ({
  l10n: { t: (text: string, ...args: unknown[]) => text.replace(/\{(\d)\}/g, (_m, i: string) => String(args[Number(i)])) },
  window: { showWarningMessage: stubs.confirm, createTerminal: (options: unknown) => { stubs.terminal(options); return { show() {}, sendText: stubs.sendText }; } },
  env: { openExternal: stubs.openExternal },
  Uri: { parse: (url: string) => url },
  Disposable: { from: (...all: { dispose(): void }[]) => ({ dispose: () => all.forEach((one) => one.dispose()) }) },
}));
vi.mock("../bfApi", () => ({ listByoProviders: stubs.listByo, activeWorkspaceRole: stubs.role, setByoProviderKey: stubs.setKey, removeByoProvider: stubs.removeByo }));
vi.mock("../gateway/gatewayRequest", () => ({ gatewayRequest: () => stubs.request }));
vi.mock("./providerConnect", () => ({ editorAccounts: () => ({ providers: ["kimi"], store: () => ({ resolve: stubs.resolve }) }) }));
vi.mock("./localAccountTest", () => ({ testAccountFromEditor: stubs.testHere }));

import { roleRefusalError } from "../bfApi/roleRefusal";
import type { ConnectionsHostMessage, DeviceConnections } from "../panels/connectionsProtocol";
import { ConnectionsPlace } from "./connectionsPlace";
import { localKeyStore } from "./localApiKeys";

const MANAGER = "BuilderForce: only a workspace manager or owner can manage connections.";
const refusal = (requiredRole: string) => roleRefusalError(403, { error: "refused", code: "role_required", details: { requiredRole } });
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function open() {
  const data = new Map<string, string>();
  const secrets = {
    get: async (key: string) => data.get(key), store: async (key: string, value: string) => { data.set(key, value); },
    delete: async (key: string) => { data.delete(key); }, onDidChange: () => ({ dispose() {} }),
  };
  const refresh = vi.fn();
  const respond = vi.fn();
  const agents = {
    list: async () => [{ id: "grok", label: "Grok", available: true }, { id: "kimi", label: "Kimi", available: false }],
    resolve: async (id: string) => (id === "grok" ? { executable: "/home/me/.grok/bin/grok" } : undefined),
    onDidChange: () => ({ dispose() {} }),
  };
  const place = new ConnectionsPlace({ secrets: secrets as never, keys: localKeyStore(secrets), agents: agents as never, refresh }, { post: vi.fn(), respond });
  const ask = async (type: ConnectionsHostMessage, payload: Record<string, unknown> = {}) => {
    respond.mockClear();
    expect(await place.handle({ type, id: "1", ...payload })).toBe(true);
    const [, ok, result, error] = respond.mock.calls[0]!;
    return ok ? result : { refused: error };
  };
  return { data, refresh, ask, place };
}

beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal("fetch", stubs.fetch); });

describe("an API key kept on this computer", () => {
  it("regression: a pasted xAI key is saved signed out, without BuilderForce seeing it, and shows as connected", async () => {
    stubs.fetch.mockImplementation(async () => answer(200, { data: [{ id: "grok-4" }] }));
    const { ask, data, refresh } = open();
    expect(await ask("connections.saveKey", { provider: "xai", target: "device", key: ' XAI_API_KEY="xai-1" ' })).toEqual({ saved: true });
    expect(data.get("builderforce.localKey.key-xai")).toBe("xai-1");
    expect(stubs.fetch.mock.calls.map(([url]) => url)).toEqual(["https://api.x.ai/v1/models"]);
    expect(stubs.setKey).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
    const device = await ask("connections.device") as DeviceConnections;
    expect(device.cards.find((card) => card.id === "xai")).toMatchObject({
      plan: "paste", deviceKey: true, keyTargets: ["device", "workspace"], agent: { id: "grok", available: true },
    });
    expect(JSON.stringify(device)).not.toContain("xai-1");
  });

  it("regression: a refused key says why, in the provider's own words, and is not stored", async () => {
    stubs.fetch.mockImplementation(async () => answer(400, { error: "Incorrect API key provided: xai-bad" }));
    const { ask, data } = open();
    expect(await ask("connections.saveKey", { provider: "xai", target: "device", key: "xai-bad" })).toEqual({
      saved: false, canSaveAnyway: false, reason: "xAI (Grok) does not accept this key (HTTP 400: Incorrect API key provided: ***).",
    });
    // Asking again with "anyway" does not store a key the provider does not know.
    expect(await ask("connections.saveKey", { provider: "xai", target: "device", key: "xai-bad", anyway: true })).toMatchObject({ saved: false });
    expect(data.size).toBe(0);
  });

  it("regression: an unreachable provider does not cost the person the key: it can be saved anyway", async () => {
    stubs.fetch.mockRejectedValue(new TypeError("fetch failed"));
    const { ask, data } = open();
    expect(await ask("connections.saveKey", { provider: "xai", target: "device", key: "xai-1" })).toMatchObject({ saved: false, canSaveAnyway: true });
    expect(await ask("connections.saveKey", { provider: "xai", target: "device", key: "xai-1", anyway: true })).toEqual({ saved: true });
    expect(data.get("builderforce.localKey.key-xai")).toBe("xai-1");
  });

  it("is tested, and removed only after a yes", async () => {
    stubs.fetch.mockImplementation(async () => answer(200, { data: [{ id: "grok-4" }] }));
    const { ask, data } = open();
    data.set("builderforce.localKey.key-xai", "xai-1");
    expect(await ask("connections.test", { provider: "xai", target: "device" })).toEqual({ ok: true, message: "xAI (Grok) accepts this key." });
    expect(await ask("connections.remove", { provider: "xai", target: "device" })).toEqual({ removed: false });
    expect(data.size).toBe(1);
    stubs.confirm.mockResolvedValue("Remove");
    expect(await ask("connections.remove", { provider: "xai", target: "device" })).toEqual({ removed: true });
    expect(data.size).toBe(0);
  });
});

describe("the workspace's connections", () => {
  it("name how each is connected, and what this role may do", async () => {
    stubs.listByo.mockResolvedValue([{ id: "xai", hasOauth: true, isConnected: false }, { id: "google", hasOauth: false, isConnected: true }]);
    stubs.role.mockResolvedValue("developer");
    expect(await open().ask("connections.workspace")).toEqual({
      connections: [{ provider: "xai", via: "plan", working: false }, { provider: "google", via: "key", working: true }], canManage: false, canTest: true,
    });
  });

  it("regression: a refusal for the Manager role is told in the manager sentence; any other failure keeps its words", async () => {
    const { ask } = open();
    stubs.listByo.mockRejectedValueOnce(refusal("manager"));
    expect(await ask("connections.workspace")).toEqual({ refused: MANAGER });
    stubs.listByo.mockRejectedValueOnce(refusal("owner"));
    expect(await ask("connections.workspace")).toEqual({ refused: "Requires Owner role" });
    stubs.listByo.mockRejectedValueOnce(new Error("fetch failed"));
    expect(await ask("connections.workspace")).toEqual({ refused: "fetch failed" });
    stubs.setKey.mockRejectedValue(refusal("manager"));
    expect(await ask("connections.saveKey", { provider: "google", target: "workspace", key: "AIza-1" })).toEqual({ refused: MANAGER });
    stubs.confirm.mockResolvedValue("Disconnect");
    stubs.removeByo.mockRejectedValue(refusal("manager"));
    expect(await ask("connections.remove", { provider: "google", target: "workspace" })).toEqual({ refused: MANAGER });
  });

  it("regression: a workspace that did not store the key is not reported as saved", async () => {
    stubs.setKey.mockResolvedValue(undefined);
    expect(await open().ask("connections.saveKey", { provider: "google", target: "workspace", key: "AIza-1" })).toHaveProperty("refused");
  });

  it("regression: a Test the server refused is worded here, not in the server's English", async () => {
    const { ask } = open();
    stubs.request.mockResolvedValueOnce({ status: 429, body: { error: "wait", code: "connection_test_cooldown" } });
    expect(await ask("connections.test", { provider: "google", target: "workspace" }))
      .toEqual({ ok: false, message: "This connection was tested a moment ago. Try again in a few seconds." });
    stubs.request.mockResolvedValueOnce({ status: 403, body: { error: "refused", code: "role_required", details: { requiredRole: "developer" } } });
    expect(await ask("connections.test", { provider: "google", target: "workspace" })).toEqual({ ok: false, message: "Requires Developer role" });
  });

  it("an account this editor calls itself is tested from here, and its credential is fetched once the plan connects", async () => {
    stubs.testHere.mockResolvedValue({ ok: true, message: "Kimi works from this machine." });
    const { ask, refresh } = open();
    expect(await ask("connections.test", { provider: "kimi", target: "workspace" })).toEqual({ ok: true, message: "Kimi works from this machine." });
    expect(stubs.request).not.toHaveBeenCalled();
    await ask("connections.planConnected", { provider: "kimi" });
    expect(stubs.resolve).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
  });
});

describe("what the page may open", () => {
  it("opens only addresses the host holds, by provider or agent", async () => {
    const { ask } = open();
    await ask("connections.openKeyPage", { provider: "xai", url: "https://evil.example" });
    await ask("connections.openAgentPage", { agent: "grok" });
    await ask("connections.openAgentPage", { agent: "https://evil.example" });
    expect(stubs.openExternal.mock.calls.map(([url]) => url)).toEqual(["https://console.x.ai/", "https://x.ai/cli"]);
  });

  it("starts an installed agent where it signs in, also when its folder is not on PATH, and no other command", async () => {
    const { ask } = open();
    await ask("connections.signInAgent", { agent: "grok" });
    expect(stubs.sendText.mock.calls).toEqual([["grok"]]);
    expect(stubs.terminal.mock.calls[0]![0].env.PATH).toContain("/home/me/.grok/bin");
    for (const agent of ["kimi", "rm -rf /"]) expect(await ask("connections.signInAgent", { agent })).toHaveProperty("refused");
    expect(stubs.sendText).toHaveBeenCalledOnce();
  });

  it("leaves every other message to the panel's other parts", async () => {
    expect(await open().place.handle({ type: "evermind.refresh" })).toBe(false);
  });
});
