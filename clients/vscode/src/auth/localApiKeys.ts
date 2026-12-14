import type { SecretStorage } from "vscode";
import { API_KEY_RUNTIMES, probeLocalRuntimes, type LocalEndpoints, type LocalRuntime, type FetchLike } from "@seanhogg/builderforce-local-inference";

const nameOf = (runtime: LocalRuntime) => `builderforce.localKey.${runtime.id}`;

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
    async add(runtime: LocalRuntime, key: string, request: FetchLike) {
      if (!API_KEY_RUNTIMES.includes(runtime)) return false;
      const [probe] = await probeLocalRuntimes(request, {
        [runtime.id]: { baseUrl: runtime.defaultBaseUrl!, token: key },
      }, { timeoutMs: 10000 });
      if (!probe?.models.length) return false;
      await secrets.store(nameOf(runtime), key);
      await refresh(runtime);
      return true;
    },
    async remove(runtime: LocalRuntime) {
      await secrets.delete(nameOf(runtime));
      configured.delete(runtime.id);
    },
  };
}

let active: ReturnType<typeof localKeyStore> | undefined;
export function bindLocalApiKeys(secrets: SecretStorage) {
  return active = localKeyStore(secrets);
}
export function localApiKeyEndpoints(): LocalEndpoints {
  return active?.endpoints() ?? {};
}
