import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { discoverWebLlmModels } from "./webllm-endpoint.js";

it("keeps each WebLLM model with its authenticated host and skips invalid announcements", async () => {
  const directory = await mkdtemp(join(tmpdir(), "webllm-hosts-"));
  const probe = vi.fn(async (url: string, init: RequestInit) => {
    const port = Number(new URL(url).port);
    expect(init.headers).toEqual({ Authorization: `Bearer token-${port}` });
    return Response.json({ data: [
      { id: `model-${port}`, tools: true, owned_by: "webllm", context_length: 4096 },
      { id: "other-engine", owned_by: "bfi" },
    ] });
  });
  vi.stubGlobal("fetch", probe);
  try {
    for (const port of [23451, 23452, 23453]) {
      const token = port === 23453 ? "" : `token-${port}`;
      await writeFile(join(directory, `${process.pid}-${port}.json`), JSON.stringify({ port, token }));
    }
    const found = await discoverWebLlmModels(directory);
    expect(found.map((model) => [model.id, model.endpoint.baseUrl, model.tools, model.contextWindow]).sort()).toEqual([
      ["model-23451", "http://127.0.0.1:23451", true, 4096],
      ["model-23452", "http://127.0.0.1:23452", true, 4096],
    ]);
    expect(probe).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    await rm(directory, { recursive: true, force: true });
  }
});
