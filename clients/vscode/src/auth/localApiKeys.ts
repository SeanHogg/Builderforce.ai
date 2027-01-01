import type { SecretStorage } from "vscode";
import { API_KEY_RUNTIMES, checkApiKey, type ApiKeyCheck, type FetchLike, type LocalEndpoints, type LocalRuntime } from "@seanhogg/builderforce-local-inference";

const nameOf = (runtime: LocalRuntime) => `builderforce.localKey.${runtime.id}`;

export type LocalKeyStore = ReturnType<typeof localKeyStore>;

export function localKeyStore(secrets: Pick<SecretStorage, "get" | "store" | "delete">) {
  const configured = new Map<string, LocalRuntime>();
  async function refresh(runtime: LocalRuntime) {
    if (await secrets.get(nameOf(runtime))) configured.set(runtime.id, runtime);
    else configured.delete(runtime.id);
  }
  return {
    async load() { await Promise.all(API_KEY_RUNTIMES.map(refresh)); },
    async changed(key: string) {
      const runtime = API_KEY_RUNTIMES.find(row => nameOf(row) === key);
      if (!runtime) return false;
      await refresh(runtime);
      return true;
    },
    endpoints(): LocalEndpoints {
      return Object.fromEntries([...configured.values()].map(runtime => [runtime.id, {
        baseUrl: runtime.defaultBaseUrl!,
        credential: async () => (await secrets.get(nameOf(runtime))) ?? null,
      }]));
    },
    has(runtimeId: string) { return configured.has(runtimeId); },
    /**
     * Checks the key with its provider and stores it when it is accepted. `anyway` also stores one the provider gave no
     * verdict on, or knows but limits; a key it does not know is never stored.
     */
    async add(runtime: LocalRuntime, key: string, request: FetchLike, { anyway = false } = {}): Promise<ApiKeyCheck & { stored: boolean }> {
      if (!API_KEY_RUNTIMES.includes(runtime)) return { outcome: "malformed", stored: false };
      const check = await checkApiKey(request, runtime, key);
      if (check.outcome === "malformed" || (check.outcome !== "ok" && !(anyway && canStoreAnyway(check)))) return { ...check, stored: false };
      await secrets.store(nameOf(runtime), check.key);
      await refresh(runtime);
      return { ...check, stored: true };
    },
    /** Asks the provider about the stored key again; undefined when there is none. */
    async test(runtime: LocalRuntime, request: FetchLike): Promise<ApiKeyCheck | undefined> {
      const key = await secrets.get(nameOf(runtime));
      return key ? checkApiKey(request, runtime, key) : undefined;
    },
    async remove(runtime: LocalRuntime) {
      await secrets.delete(nameOf(runtime));
      configured.delete(runtime.id);
    },
  };
}

/** Whether a key that was not accepted may be kept: not one the provider does not know, nor a paste that is no key. */
export function canStoreAnyway(check: ApiKeyCheck): boolean {
  return check.outcome === "unavailable" || check.outcome === "no_models" || (check.outcome === "refused" && !check.rejected);
}

let active: LocalKeyStore | undefined;
export function bindLocalApiKeys(secrets: SecretStorage) {
  return active = localKeyStore(secrets);
}
export function localApiKeyEndpoints(): LocalEndpoints {
  return active?.endpoints() ?? {};
}
