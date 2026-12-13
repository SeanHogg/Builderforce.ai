import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseBfiDiscovery, WEBLLM_HOSTS_RELATIVE_PATH, type LocalEndpoint } from "@seanhogg/builderforce-local-inference";

export const WEBLLM_PROVIDER = "webllm";

/** Multiple editor windows can host different cached models. Probe the announced
 * loopback addresses and keep the endpoint that actually serves each model. */
export async function discoverWebLlmModels(directory = join(homedir(), WEBLLM_HOSTS_RELATIVE_PATH)) {
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const hosts = await Promise.all(files.filter((file) => /^\d+-\d+\.json$/.test(file)).map(async (file) => {
    try {
      // A crashed editor may leave its announcement after the OS reuses its port.
      process.kill(Number.parseInt(file, 10), 0);
      const endpoint = parseBfiDiscovery(JSON.parse(await readFile(join(directory, file), "utf8")));
      if (!endpoint?.token) return [];
      const response = await fetch(`${endpoint.baseUrl}/v1/models`, {
        headers: { Authorization: `Bearer ${endpoint.token}` }, redirect: "error", signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return [];
      const result = await response.json() as { data: Array<{ id: string; tools?: boolean; owned_by: string; context_length?: number }> };
      return result.data.filter((m) => m.owned_by === "webllm" && typeof m.id === "string").map((m) => ({
        id: m.id, tools: m.tools === true, contextWindow: m.context_length, endpoint,
      }));
    } catch { return []; } // A host may close between reading its file and probing it.
  }));
  return hosts.flat();
}

export async function webLlmEndpointFor(id: string): Promise<LocalEndpoint> {
  const found = (await discoverWebLlmModels()).find((m) => m.id === id);
  if (!found) throw new Error(`Open the local model panel and load ${id} in WebLLM to run this turn.`);
  return found.endpoint;
}
