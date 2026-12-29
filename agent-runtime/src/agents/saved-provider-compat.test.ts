import { describe, expect, it } from "vitest";
import type { ModelProviderConfig } from "../config/types.models.js";
import { legacyLlamaMigrationMessage, normalizeSavedProvider, stripOpenAiWireSuffix } from "./saved-provider-compat.js";

function provider(p: Partial<ModelProviderConfig> & Record<string, unknown>): ModelProviderConfig {
  return { baseUrl: "", models: [], ...p } as ModelProviderConfig;
}

describe("stripOpenAiWireSuffix", () => {
  it.each([
    ["http://127.0.0.1:11434", "http://127.0.0.1:11434"],
    ["http://127.0.0.1:11434/", "http://127.0.0.1:11434"],
    ["http://127.0.0.1:11434/v1", "http://127.0.0.1:11434"],
    ["http://127.0.0.1:11434/v1/", "http://127.0.0.1:11434"],
    ["http://127.0.0.1:11434/V1//", "http://127.0.0.1:11434"],
    ["  http://host:11434/v1  ", "http://host:11434"],
    ["http://host/v1/v1", "http://host/v1"],
    ["http://host/api/v10", "http://host/api/v10"],
    ["", ""],
  ])("%s -> %s", (input, expected) => {
    expect(stripOpenAiWireSuffix(input)).toBe(expected);
  });
});

describe("normalizeSavedProvider", () => {
  it("regression: a saved api llama provider is refused with a typed result and a migration message", () => {
    const result = normalizeSavedProvider("local-gguf", provider({ api: "llama", baseUrl: "" }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.refusal.code).toBe("legacy-llama-engine");
    expect(result.refusal.providerId).toBe("local-gguf");
    expect(result.refusal.message).toBe(legacyLlamaMigrationMessage("local-gguf"));
    expect(result.refusal.message).toContain("bfi");
    expect(result.refusal.message).toContain("BuilderForce Desktop");
  });

  it("regression: a /v1-suffixed Ollama base URL is trimmed so the client does not append a second /v1", () => {
    const result = normalizeSavedProvider("ollama", provider({ api: "ollama", baseUrl: "http://192.168.20.14:11434/v1/" }));
    expect(result).toEqual({
      ok: true,
      changed: true,
      provider: expect.objectContaining({ api: "ollama", baseUrl: "http://192.168.20.14:11434" }),
    });
  });

  it("leaves an already-clean Ollama provider unchanged (same object)", () => {
    const p = provider({ api: "ollama", baseUrl: "http://127.0.0.1:11434" });
    const result = normalizeSavedProvider("ollama", p);
    expect(result).toEqual({ ok: true, changed: false, provider: p });
    expect(result.ok && result.provider).toBe(p);
  });

  it("does not touch a /v1 base URL on an OpenAI-compatible provider", () => {
    const p = provider({ api: "openai-completions", baseUrl: "http://127.0.0.1:8000/v1" });
    const result = normalizeSavedProvider("vllm", p);
    expect(result.ok && result.provider.baseUrl).toBe("http://127.0.0.1:8000/v1");
    expect(result.ok && result.changed).toBe(false);
  });
});
