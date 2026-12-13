import { randomBytes } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { isServableLocalModel, WEBLLM_ENGINE_BASE_URL, WEBLLM_HOSTS_RELATIVE_PATH } from "@seanhogg/builderforce-local-inference";
import type { HostPageEngineBridge } from "./pageEngineBridge";

/** Adapt the webview's existing WebLLM engine to the native runtime's chat transport. */
export async function startWebLlmNativeConnector(
  bridge: Pick<HostPageEngineBridge, "engines" | "fetch">,
  directory = join(homedir(), WEBLLM_HOSTS_RELATIVE_PATH),
) {
  const token = randomBytes(32).toString("hex");
  const engine = bridge.engines.find((entry) => entry.runtime === "webllm");
  if (!engine) throw new Error("WebLLM engine missing from the page bridge");
  const dispatch = bridge.fetch(async () => { throw new Error("WebLLM page route unavailable"); });
  async function handle(req: IncomingMessage, res: ServerResponse) {
    if (req.headers.host !== `127.0.0.1:${req.socket.localPort}` || req.headers.origin ||
        req.headers.authorization !== `Bearer ${token}`) {
      res.writeHead(403).end();
      return;
    }
    if (req.method === "GET" && req.url === "/v1/models") {
      const probe = await engine!.probe();
      const data = (probe?.models ?? []).filter(isServableLocalModel).map((model) => ({
        id: model.model, owned_by: "webllm", context_length: model.contextTokens, tools: model.tools === true,
      }));
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data }));
      return;
    }
    if (req.method !== "POST" || req.url !== "/v1/chat/completions") {
      res.writeHead(404).end();
      return;
    }
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length;
      if (bytes > 8 * 1024 * 1024) {
        res.writeHead(413).end();
        req.resume();
        return;
      }
      chunks.push(chunk);
    }
    const reply = await dispatch(`${WEBLLM_ENGINE_BASE_URL}/v1/chat/completions`, {
      method: "POST", body: Buffer.concat(chunks).toString("utf8"), signal: controller.signal,
    });
    res.writeHead(reply.status, { "content-type": reply.headers.get("content-type") ?? "application/json" });
    if (reply.body) await pipeline(Readable.from(reply.body as unknown as AsyncIterable<Uint8Array>), res);
    else res.end();
  }
  const server = createServer((req, res) => {
    void handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(503);
      res.end();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing WebLLM connector address");
  server.unref();
  const file = join(directory, `${process.pid}-${address.port}.json`);
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(file + ".tmp", JSON.stringify({ port: address.port, token }), { mode: 0o600, flag: "wx" });
    await rename(file + ".tmp", file);
  } catch (error) {
    server.close();
    await rm(file + ".tmp", { force: true });
    throw error;
  }
  return {
    async dispose() {
      server.close();
      server.closeAllConnections();
      await rm(file, { force: true });
    },
  };
}
