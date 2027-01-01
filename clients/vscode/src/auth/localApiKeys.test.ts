import { describe, expect, it, vi } from "vitest";
import { API_KEY_RUNTIMES } from "@seanhogg/builderforce-local-inference";
import { localKeyStore } from "./localApiKeys";

describe("machine-local API keys", () => {
  it("regression: validates at the provider, restores the endpoint and removes only its key", async () => {
    const data = new Map([["builderforce.apiKey", "platform"]]);
    const secrets = {
      get: async (key: string) => data.get(key),
      store: async (key: string, value: string) => { data.set(key, value); },
      delete: async (key: string) => { data.delete(key); },
    };
    const store = localKeyStore(secrets);
    const runtime = API_KEY_RUNTIMES.find(row => row.id === "key-openai")!;
    const request = vi.fn(async () => Response.json({ data: [{ id: "model" }] }));
    expect(await store.add(runtime, "test-key", request)).toMatchObject({ stored: true });
    expect(request).toHaveBeenCalledWith("https://api.openai.com/v1/models", expect.objectContaining({ redirect: "error" }));
    expect(data.get("builderforce.localKey.key-openai")).toBe("test-key");
    const reopened = localKeyStore(secrets);
    await reopened.load();
    const endpoint = reopened.endpoints()[runtime.id]!;
    expect(JSON.stringify(endpoint)).not.toContain("test-key");
    expect(await endpoint.credential?.()).toBe("test-key");
    expect(await store.add(runtime, "invalid", async () => new Response(null, { status: 401 }), { anyway: true })).toMatchObject({ outcome: "refused", stored: false });
    expect(await endpoint.credential?.()).toBe("test-key");
    await store.remove(runtime);
    expect(await endpoint.credential?.()).toBeNull();
    expect(store.endpoints()).toEqual({});
    expect(data.get("builderforce.apiKey")).toBe("platform");
  });
});
