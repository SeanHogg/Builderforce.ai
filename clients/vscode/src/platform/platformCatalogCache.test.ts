import { expect, it, vi } from "vitest";
import type * as vscode from "vscode";
import { clearPlatformToolsCache, listPlatformTools } from "./platformTools";

vi.mock("vscode", () => ({}));
vi.mock("../gateway/gateway", () => ({
  getApiKey: async () => "test-key",
  getBaseUrl: () => "http://api.test",
}));

it("regression: changing the MCP connection set drops the prepared dispatch catalog", async () => {
  const onCache = vi.fn();
  let name = "first";
  const fetchCatalog = vi.fn(async () => Response.json({
    tools: [{ extensionId: "external", tool: name, name, description: "", parameters: {}, mutates: false }],
  }));
  vi.stubGlobal("fetch", fetchCatalog);
  const read = () => listPlatformTools({} as vscode.SecretStorage, undefined, undefined, onCache);
  try {
    const server = {
      id: "external", name: "example", serverUrl: "https://example.test", enabled: true,
      hasSecret: false, authKind: "none" as const, oauthConnectedAt: null, allowedTools: ["a", "b"],
    };
    clearPlatformToolsCache([server]);
    const cold = await read();
    clearPlatformToolsCache([{ ...server, allowedTools: ["b", "a"] }]);
    const warm = await read();
    expect(warm[0]?.name).toBe("first");
    expect(warm[0]?.execute).not.toBe(cold[0]?.execute);
    name = "second";
    clearPlatformToolsCache([{ ...server, allowedTools: ["b"] }]);
    expect((await read())[0]?.name).toBe("second");
    expect(fetchCatalog).toHaveBeenCalledTimes(2);
    expect(onCache.mock.calls).toEqual([[false], [true], [false]]);
  } finally {
    vi.unstubAllGlobals();
    clearPlatformToolsCache();
  }
});
