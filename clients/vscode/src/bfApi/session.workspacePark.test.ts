import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  EventEmitter: class {
    private listeners: Array<(e: unknown) => void> = [];
    event = (l: (e: unknown) => void) => { this.listeners.push(l); return { dispose: () => undefined }; };
    fire(e: unknown) { for (const l of this.listeners) l(e); }
  },
}));
vi.mock("../gateway/gateway", () => ({ getApiKey: async () => "bfk_stored", getBaseUrl: () => "https://api.example" }));
vi.mock("../sync/outboxStorage", () => ({ setOutboxScope: () => undefined, trackReachability: <T>(p: T) => p }));

import { clearJwt, dropWorkspaceSelection, exchangeJwt, onEditorKeyRejected, onWorkspaceParkChange, setSelectedWorkspace, workspacePark } from "./session";

const realFetch = globalThis.fetch;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Base exchange answers for tenant 1; each re-scope takes the next queued answer (a thrown Error = a network failure). */
function stubApi(...rescopes: Array<Response | Error>) {
  const queue = [...rescopes];
  globalThis.fetch = (async (url: string) => {
    if (String(url).includes("/tenant-api-key-token")) return json({ token: "base.jwt", expiresIn: 3600, tenantId: 1 });
    const next = queue.shift() ?? json({}, 500);
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
}

beforeEach(() => {
  clearJwt();
  setSelectedWorkspace(undefined);
});
afterEach(() => { globalThis.fetch = realFetch; });

describe("the session records WHY a workspace is parked", () => {
  it("a network failure parks as unreachable, with no status", async () => {
    setSelectedWorkspace(7);
    stubApi(new TypeError("fetch failed"));
    expect(await exchangeJwt({} as never)).toBe("base.jwt");
    expect(workspacePark()).toMatchObject({ tenantId: 7, keyTenantId: 1, reason: "unreachable" });
    expect(workspacePark()?.status).toBeUndefined();
  });

  it("a 503 parks as unreachable with its status", async () => {
    setSelectedWorkspace(7);
    stubApi(json({}, 503));
    await exchangeJwt({} as never);
    expect(workspacePark()).toMatchObject({ reason: "unreachable", status: 503 });
  });

  it("a 404 (after the legacy-route fallback) parks as invalid_response with its status", async () => {
    setSelectedWorkspace(7);
    stubApi(json({}, 404), json({}, 404));
    await exchangeJwt({} as never);
    expect(workspacePark()).toMatchObject({ reason: "invalid_response", status: 404 });
  });

  it("an OK answer with no usable token parks as invalid_response", async () => {
    setSelectedWorkspace(7);
    stubApi(json({ nonsense: true }));
    await exchangeJwt({} as never);
    expect(workspacePark()).toMatchObject({ reason: "invalid_response", status: 200 });
  });

  it("editor_key_required parks with that reason", async () => {
    setSelectedWorkspace(7);
    stubApi(json({ error: "x", code: "editor_key_required" }, 403));
    await exchangeJwt({} as never);
    expect(workspacePark()).toMatchObject({ tenantId: 7, keyTenantId: 1, reason: "editor_key_required" });
  });

  it("a re-recorded identical park keeps its `since` and does not notify again", async () => {
    setSelectedWorkspace(7);
    const seen = vi.fn();
    const off = onWorkspaceParkChange(seen);
    stubApi(json({}, 503), json({}, 503));
    await exchangeJwt({} as never);
    const since = workspacePark()?.since;
    await exchangeJwt({} as never, true);
    off();
    expect(workspacePark()?.since).toBe(since);
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe("a stale base whose refresh cannot reach the gateway", () => {
  it("regression: an offline base refresh parks the workspace as unreachable and does not fire editorKeyRejected", async () => {
    setSelectedWorkspace(7);
    let baseCalls = 0;
    globalThis.fetch = (async (url: string) => {
      if (String(url).includes("/tenant-api-key-token")) {
        baseCalls += 1;
        if (baseCalls > 1) throw new TypeError("offline");
        return json({ token: "base.jwt", expiresIn: 3600, tenantId: 1 });
      }
      return json({}, 401);
    }) as typeof fetch;
    const rejected = vi.fn();
    const off = onEditorKeyRejected(rejected);
    await exchangeJwt({} as never);
    off.dispose();
    expect(baseCalls).toBe(2);
    expect(workspacePark()).toMatchObject({ tenantId: 7, reason: "unreachable" });
    expect(rejected).not.toHaveBeenCalled();
  });
});

describe("the park is cleared when it no longer describes the session", () => {
  async function parked() {
    setSelectedWorkspace(7);
    stubApi(json({}, 503));
    await exchangeJwt({} as never);
    expect(workspacePark()).toBeDefined();
  }

  it("on a successful mint", async () => {
    await parked();
    stubApi(json({ token: "scoped.jwt", expiresIn: 3600 }));
    expect(await exchangeJwt({} as never, true)).toBe("scoped.jwt");
    expect(workspacePark()).toBeUndefined();
  });

  it("when another workspace is selected", async () => {
    await parked();
    setSelectedWorkspace(8);
    expect(workspacePark()).toBeUndefined();
  });

  it("when the selection is dropped", async () => {
    await parked();
    dropWorkspaceSelection(7);
    expect(workspacePark()).toBeUndefined();
  });

  it("on clearJwt", async () => {
    await parked();
    clearJwt();
    expect(workspacePark()).toBeUndefined();
  });

  it("regression: a parked workspace still hands back the base token (behaviour unchanged)", async () => {
    setSelectedWorkspace(7);
    stubApi(json({}, 503));
    expect(await exchangeJwt({} as never)).toBe("base.jwt");
  });
});
