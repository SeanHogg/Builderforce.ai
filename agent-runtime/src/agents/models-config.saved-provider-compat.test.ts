import path from "node:path";
import { describe, expect, it } from "vitest";
import type { ModelProviderConfig } from "../config/types.models.js";
import { withModelsTempHome } from "./models-config.e2e-harness.js";
import { normalizeProviders } from "./models-config.providers.js";

// The config load seam: every models.json write runs `normalizeProviders`, so a saved provider the
// removed engines left behind is handled there — refused (api "llama") or trimmed (an Ollama `/v1`).

function provider(p: Record<string, unknown>): ModelProviderConfig {
  return { baseUrl: "", models: [], ...p } as unknown as ModelProviderConfig;
}

describe("normalizeProviders — saved-config compatibility", () => {
  it("regression: a saved api llama provider is not loaded; the other providers are", async () => {
    await withModelsTempHome(async (home) => {
      const out = await normalizeProviders({
        agentDir: path.join(home, "agent"),
        providers: {
          gguf: provider({ api: "llama", baseUrl: "" }),
          ollama: provider({ api: "ollama", baseUrl: "http://127.0.0.1:11434" }),
        },
      });
      expect(Object.keys(out ?? {})).toEqual(["ollama"]);
    });
  });

  it("regression: a /v1-suffixed Ollama base URL is saved without the suffix", async () => {
    await withModelsTempHome(async (home) => {
      const out = await normalizeProviders({
        agentDir: path.join(home, "agent"),
        providers: { ollama: provider({ api: "ollama", baseUrl: "http://127.0.0.1:11434/v1" }) },
      });
      expect(out?.ollama?.baseUrl).toBe("http://127.0.0.1:11434");
    });
  });
});
