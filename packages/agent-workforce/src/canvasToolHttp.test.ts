import { describe, expect, it, vi } from "vitest";
import { relayCanvasPort } from "./browser.js";
import { CANVAS_TOOL_PATH, createCanvasToolHttpClient, grantedCanvasToolSchemas } from "./canvasToolHttp.js";
import type { FetchJson } from "./fetchJson.js";
import type { WorkforceAgent } from "./org.js";

const SESSION = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const input = { sessionId: SESSION, agent: { id: "content" }, tool: "canvas.objects.add", args: { kind: "note" } };

describe("createCanvasToolHttpClient", () => {
  it("posts the board, tool, arguments and agent to the one route and returns the result", async () => {
    const fetchJson = vi.fn<FetchJson>(async () => ({ status: 200, body: { ok: true, result: { ok: true }, revision: 2, written: true } }));
    expect(await createCanvasToolHttpClient({ fetchJson }).call(input)).toEqual({ ok: true, result: { ok: true } });
    const [path, init] = fetchJson.mock.calls[0]!;
    expect(path).toBe(CANVAS_TOOL_PATH);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ sessionId: SESSION, tool: "canvas.objects.add", arguments: { kind: "note" }, agent: { id: "content" } });
  });

  it("returns a refusal as data, mapping the API's extra codes into the in-tab vocabulary", async () => {
    const answer = (code: string) => createCanvasToolHttpClient({ fetchJson: async () => ({ status: 200, body: { ok: false, code, reason: "why" } }) }).call(input);
    expect(await answer("not_granted")).toEqual({ ok: false, code: "not_granted", reason: "why" });
    expect(await answer("rejected_by_gate")).toEqual({ ok: false, code: "invalid_arguments", reason: "why" });
    expect(await answer("conflict")).toEqual({ ok: false, code: "unavailable", reason: "why" });
  });

  it("answers an HTTP failure as unavailable, naming the status or the API's error, and never throws", async () => {
    const http500 = await createCanvasToolHttpClient({ fetchJson: async () => ({ status: 500, body: null }) }).call(input);
    expect(http500).toMatchObject({ ok: false, code: "unavailable" });
    expect((http500 as { reason: string }).reason).toContain("500");
    const http404 = await createCanvasToolHttpClient({ fetchJson: async () => ({ status: 404, body: { error: "Board not found" } }) }).call(input);
    expect((http404 as { reason: string }).reason).toContain("Board not found");
  });

  it("regression: says nothing changed only when the API refused the call", async () => {
    const reasonFor = async (fetchJson: FetchJson) => ((await createCanvasToolHttpClient({ fetchJson }).call(input)) as { reason: string }).reason;
    expect(await reasonFor(async () => ({ status: 404, body: null }))).toContain("Nothing changed");
    for (const unsure of [async () => ({ status: 500, body: null }), async () => ({ status: 200, body: null }), async () => { throw new Error("offline"); }] as FetchJson[]) {
      expect(await reasonFor(unsure)).toMatch(/may have changed/);
    }
  });

  it("answers a transport failure and a body that is not JSON as unavailable", async () => {
    const offline = await createCanvasToolHttpClient({ fetchJson: async () => { throw new Error("offline"); } }).call(input);
    expect(offline).toMatchObject({ ok: false, code: "unavailable" });
    expect((offline as { reason: string }).reason).toContain("offline");
    const notJson = await createCanvasToolHttpClient({ fetchJson: async () => { throw new Error("The platform answered 200 with a body that is not JSON: x"); } }).call(input);
    expect(notJson).toMatchObject({ ok: false, code: "unavailable" });
    expect(await createCanvasToolHttpClient({ fetchJson: async () => ({ status: 200, body: null }) }).call(input)).toMatchObject({ ok: false, code: "unavailable" });
  });
});

describe("grantedCanvasToolSchemas", () => {
  it("advertises the granted tools with the contract's real argument schema", () => {
    const [schema] = grantedCanvasToolSchemas({ tools: ["knowledge.search", "canvas.objects.add"] });
    expect(schema?.function.name).toBe("canvas_objects_add");
    expect((schema?.function.parameters as { required?: string[] }).required).toEqual(["kind"]);
    expect(grantedCanvasToolSchemas({ tools: [] })).toEqual([]);
  });
});

describe("relayCanvasPort", () => {
  const agent = { id: "content", role: "writer", tools: ["canvas.objects.add"] } as unknown as WorkforceAgent;
  const relayOf = (platformFetch: unknown) => ({ platformFetch });

  it("is none without a relay platform call or without a board", () => {
    expect(relayCanvasPort(undefined, SESSION)).toBeUndefined();
    expect(relayCanvasPort({}, SESSION)).toBeUndefined();
    expect(relayCanvasPort(relayOf(async () => ({ status: 200, body: null })), undefined)).toBeUndefined();
    expect(relayCanvasPort(relayOf(async () => ({ status: 200, body: null })), "")).toBeUndefined();
  });

  it("posts the board, the catalog key (not the function name) and the agent through the relay", async () => {
    const platformFetch = vi.fn(async () => ({ status: 200, body: { ok: true, result: { id: "o1" } } }));
    const port = relayCanvasPort(relayOf(platformFetch), SESSION)!;
    expect(await port.call(agent, "canvas_objects_add", { kind: "note" })).toEqual({ ok: true, result: { id: "o1" } });
    const request = (platformFetch.mock.calls[0] as unknown as [{ path: string; method: string; body: string }])[0];
    expect(request.path).toBe(CANVAS_TOOL_PATH);
    expect(request.method).toBe("POST");
    expect(JSON.parse(request.body)).toEqual({ sessionId: SESSION, tool: "canvas.objects.add", arguments: { kind: "note" }, agent: { id: "content" } });
    expect(port.schemas(agent).map((schema) => schema.function.name)).toEqual(["canvas_objects_add"]);
  });

  it("refuses an ungranted tool locally without a platform call", async () => {
    const platformFetch = vi.fn(async () => ({ status: 200, body: null }));
    const port = relayCanvasPort(relayOf(platformFetch), SESSION)!;
    expect(await port.call({ ...agent, tools: [] } as unknown as WorkforceAgent, "canvas_objects_add", {})).toMatchObject({ ok: false, code: "not_granted" });
    expect(platformFetch).not.toHaveBeenCalled();
  });
});
