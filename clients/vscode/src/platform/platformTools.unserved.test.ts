/**
 * Regression: the gateway catalog advertises `runtime.workforce_launch|status|assign|stop`, which only a web browser
 * tab answers — from VS Code the server can only say "press Run in your browser". The editor's chat leaves them out,
 * so the model launches the workforce with the local `workspace_launch_app` tool instead.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as vscode from "vscode";

vi.mock("vscode", () => ({}));

vi.mock("../gateway/gateway", () => ({
  getApiKey: vi.fn(async () => "test-api-key"),
  getBaseUrl: () => "http://api.test",
}));

import { clearPlatformToolsCache, listPlatformTools, vsixServesPlatformTool } from "./platformTools";

const secrets = {} as unknown as vscode.SecretStorage;
const entry = (extensionId: string, tool: string) => ({
  extensionId,
  tool,
  name: `${extensionId}_${tool.replace(/\./g, "_")}`,
  description: tool,
  parameters: { type: "object", properties: {} },
  mutates: true,
});
const WORKFORCE = ["runtime.workforce_launch", "runtime.workforce_status", "runtime.workforce_assign", "runtime.workforce_stop"];

beforeEach(() => {
  vi.stubGlobal("fetch", async (input: unknown): Promise<Response> => {
    if (String(input) === "http://api.test/llm/v1/mcp/tools?names=canonical") {
      const tools = [...WORKFORCE.map((tool) => entry("builtin", tool)), entry("builtin", "runtime.preview_status"), entry("builtin", "projects.list")];
      return new Response(JSON.stringify({ tools }), { status: 200 });
    }
    return new Response("unexpected url", { status: 404 });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearPlatformToolsCache();
});

describe("runtime.workforce_* in the VS Code chat", () => {
  it("regression: is not advertised; every other platform tool still is", async () => {
    const names = (await listPlatformTools(secrets)).map((tool) => tool.name);
    expect(names.some((name) => name.includes("workforce"))).toBe(false);
    expect(names).toEqual(["builtin_runtime_preview_status", "builtin_projects_list"]);
  });

  it("is filtered only for the built-in platform tools", () => {
    for (const tool of WORKFORCE) expect(vsixServesPlatformTool({ extensionId: "builtin", tool })).toBe(false);
    expect(vsixServesPlatformTool({ extensionId: "acme", tool: "runtime.workforce_launch" })).toBe(true);
    expect(vsixServesPlatformTool({ extensionId: "builtin", tool: "runtime.preview_status" })).toBe(true);
  });
});
