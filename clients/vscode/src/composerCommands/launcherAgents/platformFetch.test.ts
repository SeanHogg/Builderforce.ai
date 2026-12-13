import { describe, expect, it, vi } from "vitest";

// The default `authedFetch` is bfApi/transport, which imports the `vscode` module; every case injects its own.
vi.mock("../../bfApi/transport", () => ({ fetchAuthed: vi.fn() }));

import { vsixPlatformFetch } from "./platformFetch";

const secrets = {} as never;
const signal = new AbortController().signal;

describe("vsixPlatformFetch", () => {
  it("calls the API with the signed-in session and answers status and parsed JSON", async () => {
    const authed = vi.fn(async () => new Response(JSON.stringify({ id: "Tone" }), { status: 201 }));
    const answer = await vsixPlatformFetch(secrets, authed as never)({ path: "/api/workforce/memory", method: "POST", body: "{}" }, signal);
    expect(answer).toEqual({ status: 201, body: { id: "Tone" } });
    expect(authed).toHaveBeenCalledWith(secrets, "/api/workforce/memory", expect.objectContaining({ method: "POST", body: "{}", signal }));
  });

  it("regression: signed out is an error the page's adapter reports, never an empty answer", async () => {
    const authed = vi.fn(async () => undefined);
    await expect(vsixPlatformFetch(secrets, authed as never)({ path: "/api/workforce/memory" }, signal)).rejects.toThrow("Not signed in");
  });

  it("regression: canvas-tool and every spelling that reaches it, or leaves the platform host, is refused before any fetch", async () => {
    const authed = vi.fn(async () => new Response("{}", { status: 200 }));
    const fetchPath = vsixPlatformFetch(secrets, authed as never);
    const refused = [
      "/api/workforce/canvas-tool",
      "/api/workforce/canvas-tool?x=1",
      "/api/workforce/canvas-tool/",
      "/api/workforce/canvas%2Dtool",
      "/api/workforce/./canvas-tool",
      "/api/x/../workforce/canvas-tool",
      "/api/workforce\\canvas-tool",
      "/api/workforce/canvas\t-tool",
      "/api/creation-sessions/abc/agent-canvas-tool",
      "//evil/x",
      "@evil.example/x",
    ];
    for (const path of refused) {
      await expect(fetchPath({ path, method: "POST", body: "{}" }, signal)).rejects.toThrow("relays only the agents' memory path");
    }
    expect(authed).not.toHaveBeenCalled();
  });

  it("regression: a percent-encoded memory query is relayed, while %2e or a backslash in the path part is still refused", async () => {
    const authed = vi.fn(async () => new Response("{}", { status: 200 }));
    const fetchPath = vsixPlatformFetch(secrets, authed as never);
    const input = "/api/workforce/memory?" + new URLSearchParams({ scope: "app-1", agent: "writer", q: "café, tone?" }).toString();
    const u = new URL(input, "https://relay.invalid");
    await fetchPath({ path: input }, signal);
    expect(authed).toHaveBeenCalledWith(secrets, u.pathname + u.search, expect.anything());
    authed.mockClear();
    for (const path of ["/api/workforce/%2e/memory?a=1", "/api/workforce\\memory?a=1"]) {
      await expect(fetchPath({ path }, signal)).rejects.toThrow("relays only the agents' memory path");
    }
    expect(authed).not.toHaveBeenCalled();
  });

  it("regression: checkpoint and inbox requests stay inside the linked project", async () => {
    const authed = vi.fn(async () => Response.json({ ok: true }));
    const relay = vsixPlatformFetch(secrets, authed as never, "42");
    for (const request of [
      { path: "/api/workforce/checkpoint?applicationId=42", method: "PUT", body: "{}" },
      { path: "/api/workforce/inbox", method: "POST", body: JSON.stringify({ applicationId: "42" }) },
      { path: "/api/workforce/inbox/cursor", method: "PUT", body: JSON.stringify({ applicationId: "42" }) },
    ]) await expect(relay(request, signal)).resolves.toMatchObject({ status: 200 });
    await expect(relay({ path: "/api/workforce/checkpoint?applicationId=43" }, signal)).rejects.toThrow();
    await expect(relay({ path: "/api/workforce/inbox", method: "POST", body: '{"applicationId":"43"}' }, signal)).rejects.toThrow();
    expect(authed).toHaveBeenCalledTimes(3);
  });

  it("regression: the allowlisted memory path reaches authedFetch as its canonical path", async () => {
    const authed = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const answer = await vsixPlatformFetch(secrets, authed as never)({ path: "/api/workforce/memory?agent=a" }, signal);
    expect(answer).toEqual({ status: 200, body: { ok: true } });
    expect(authed).toHaveBeenCalledTimes(1);
    expect(authed).toHaveBeenCalledWith(secrets, "/api/workforce/memory?agent=a", expect.anything());
  });
});
