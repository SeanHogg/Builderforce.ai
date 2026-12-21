/** Bind the shared catalog to a single agent's Shield-checked environment port. */
import {
  createRepoCapabilities, listFilesTool, readFileTool, runCommandTool, repoMapTool, semanticSearchTool, searchCodeTool, shellTokens, splitShellSegments, writeFileTool,
  type CapabilityProvider, type ToolDefinition,
} from "@builderforce/agent-tools";
import { environmentGraph } from "./environmentGraph.js";
import type { EnvironmentToolPort, EnvToolRefusal } from "./envContract.js";
import type { IdempotencyKey } from "./idempotentTools.js";

export const environmentTools = new Map<string, ToolDefinition>([
  ["env.fs.list", listFilesTool], ["env.fs.read", readFileTool],
  ["env.fs.write", writeFileTool], ["env.run", runCommandTool],
]);

/** Search needs both primitives. It confers no access beyond the agent's existing grants. */
export const environmentSearch = [searchCodeTool, repoMapTool, semanticSearchTool];

export async function executeEnvironmentTool(
  tool: ToolDefinition, args: Record<string, unknown>, port: EnvironmentToolPort,
  key: IdempotencyKey | undefined, allowed: ReadonlySet<string>, signal?: AbortSignal,
) {
  let refusal: EnvToolRefusal | undefined;
  async function call(name: string, input: Record<string, unknown>) {
    signal?.throwIfAborted();
    if (refusal) throw new Error(refusal.detail);
    const result = await port.call(name, input, key);
    if (!result.ok) {
      refusal = result.refusal;
      throw new Error(refusal.detail);
    }
    return result.result as Record<string, unknown>;
  }
  const { repoRead, repoWrite } = createRepoCapabilities({
    async *list(dir) {
      const { entries } = await call("env.fs.list", { path: dir || "." });
      for (const entry of entries as { name: string; kind: string }[]) {
        yield { path: dir ? dir + "/" + entry.name : entry.name, kind: entry.kind === "directory" ? "dir" : "file" };
      }
    },
    async read(path, { maxBytes }) {
      if (tool === writeFileTool && !allowed.has("env.fs.read")) throw new Error("Read probe unavailable");
      const { found, content } = await call("env.fs.read", { path });
      if (found === false) return { status: "not_found" };
      if (typeof content !== "string") throw new Error("Missing file content");
      const bytes = new TextEncoder().encode(content);
      return { status: "ok", content: bytes.length > maxBytes ? new TextDecoder().decode(bytes.subarray(0, maxBytes)) : content, truncated: bytes.length > maxBytes };
    },
    async write(path, content) { await call("env.fs.write", { path, content }); },
    async remove() { throw new Error("Environment deletion is unavailable"); },
  });
  const caps: CapabilityProvider = {
    capabilities: new Set(tool.requires),
    ...(allowed.has("env.fs.read") || tool !== writeFileTool ? { repoRead } : {}),
    repoWrite,
    semantic: environmentGraph(repoRead, signal),
    shell: {
      async run(line, options) {
        const segments = splitShellSegments(line);
        const [command, ...argv] = shellTokens(line);
        if (!command || segments?.length !== 1) return { ok: false, error: "Expected one environment command" };
        const { exitCode, output } = await call("env.run", { command, args: argv, ...(options?.cwd ? { cwd: options.cwd } : {}) });
        return { ok: exitCode === 0, exitCode: Number(exitCode), stdout: String(output ?? "") };
      },
    },
  };
  try {
    const result = await tool.execute(args, { caps, ...(signal ? { signal } : {}) });
    if (!refusal) return { data: result.data, isError: result.isError || result.data.ok === false };
  } catch (error) {
    if (!refusal) throw error;
  }
  return { data: { ok: false, refusal, error: refusal.detail }, isError: true };
}
