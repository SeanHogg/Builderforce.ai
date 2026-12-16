import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveProviderApiKey } from "./web-shared.js";

describe("resolveProviderApiKey (one key resolver for web_fetch and web_search)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("prefers the config block's apiKey over the environment", () => {
    vi.stubEnv("TEST_WEB_KEY", "from-env");
    expect(resolveProviderApiKey({ apiKey: "from-config" }, "TEST_WEB_KEY")).toBe("from-config");
  });

  it("falls back to the named environment variable when the config has no usable key", () => {
    vi.stubEnv("TEST_WEB_KEY", "from-env");
    expect(resolveProviderApiKey(undefined, "TEST_WEB_KEY")).toBe("from-env");
    expect(resolveProviderApiKey({ apiKey: 42 }, "TEST_WEB_KEY")).toBe("from-env");
    expect(resolveProviderApiKey({}, "TEST_WEB_KEY")).toBe("from-env");
  });

  it("is undefined when neither holds a key", () => {
    vi.stubEnv("TEST_WEB_KEY", "");
    expect(resolveProviderApiKey({ apiKey: "" }, "TEST_WEB_KEY")).toBeUndefined();
  });
});
