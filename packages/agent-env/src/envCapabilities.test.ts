/**
 * An environment tool call is dispatched straight to the agent's port, its result passed through the tool-output policy —
 * with no in-process MCP server, so the browser bundle carries neither the MCP SDK nor zod.
 */
import { describe, expect, it } from "vitest";
import { createEnvCapabilities } from "./envCapabilities.js";
import type { EnvironmentToolPort } from "./envContract.js";

const ENV = { callId: "call-1", step: 3, progress: { rungs: {} } } as never;

function capabilities(call: EnvironmentToolPort["call"]) {
  return createEnvCapabilities({ port: { call } as EnvironmentToolPort, allowlist: ["env.fs.read", "env.run"], runId: "run-1" });
}

describe("createEnvCapabilities dispatch", () => {
  it("regression: calls the port with the idempotency key and returns its result as data", async () => {
    const seen: unknown[] = [];
    const { platform } = capabilities(async (key, input, idempotency) => {
      seen.push([key, input, idempotency]);
      return { ok: true, result: { found: true, content: "hello" } } as never;
    });
    const result = await platform.execute("read_file", { path: "a.txt" }, ENV);
    expect(result.data).toMatchObject({ ok: true, content: "hello" });
    expect(seen).toEqual([["env.fs.read", { path: "a.txt" }, { runId: "run-1", step: 3, toolCallId: "call-1" }]]);
  });

  it("returns a typed refusal as an error result, never a throw", async () => {
    const { platform } = capabilities(async () => ({ ok: false, refusal: { code: "tool-not-allowed", tool: "env.run", detail: "not allowed" } }) as never);
    const result = await platform.execute("run_command", { command: "ls" }, ENV);
    expect(result.isError).toBe(true);
    expect(result.data).toMatchObject({ ok: false, error: "not allowed" });
  });

  it("turns a port failure into an error result with its message", async () => {
    const { platform } = capabilities(async () => {
      throw new Error("disk is on fire");
    });
    const result = await platform.execute("read_file", { path: "a" }, ENV);
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.data)).toContain("disk is on fire");
  });

  it("regression: a 20 KB tool result reaches the model truncated, not undefined", async () => {
    const big = "x".repeat(20_000);
    const text = capabilities(async () => ({ ok: true, result: { found: true, content: big } }) as never);
    const asObject = await text.platform.execute("read_file", { path: "big.txt" }, ENV);
    expect(asObject.data).toBeDefined();
    expect(asObject.isError).toBeUndefined();
    expect(JSON.stringify(asObject.data).length).toBeLessThan(big.length);
    // A string payload is fitted to the cap too, and an error result stays an error.
    const failing = capabilities(async () => ({ ok: true, result: big, isError: true }) as never);
    const asString = await failing.platform.execute("read_file", { path: "big.txt" }, ENV);
    expect(asString.data).toBeDefined();
  });

  it("refuses a name that is not an environment tool", async () => {
    const { platform } = capabilities(async () => ({ ok: true, result: {} }) as never);
    expect((await platform.execute("not_a_tool", {}, ENV)).isError).toBe(true);
  });
});

it("regression: the shared catalog operates through the agent port and requires both grants for search", async () => {
  const port: EnvironmentToolPort = {
    async call(key) {
      if (key === "env.fs.list") return { ok: true, result: { entries: [{ name: "sum.ts", kind: "file" }] } };
      if (key === "env.fs.read") return { ok: true, result: { found: true, content: "export function sum(a: number, b: number) { return a + b; }" } };
      throw new Error(key);
    },
  };
  const tools = (allowlist: string[]) => createEnvCapabilities({ port, allowlist, runId: "test" }).platform;
  const read = tools(["env.fs.read"]);
  expect(read.schemas({ rungs: {} }).map(s => s.function.name)).toEqual(["read_file"]);
  const both = tools(["env.fs.read", "env.fs.list"]);
  const { readFileTool, listFilesTool, searchCodeTool, repoMapTool, semanticSearchTool } = await import("@builderforce/agent-tools");
  for (const tool of [readFileTool, listFilesTool, searchCodeTool, repoMapTool, semanticSearchTool]) {
    expect(both.schemas({ rungs: {} }).filter(s => s.function.name === tool.name)).toEqual([tool.schema]);
    const result = await both.execute(tool.name, { query: "sum", ...(tool === readFileTool ? { path: "sum.ts" } : {}) }, ENV);
    expect(result.isError).toBeUndefined();
    expect(JSON.stringify(result.data)).toContain("sum");
  }
});

it("regression: private keys and retired spellings cannot dispatch as additional tools", async () => {
  const calls: string[] = [];
  const { platform } = capabilities(async key => {
    calls.push(key);
    return { ok: true, result: { found: true, content: "hello" } };
  });
  for (const name of ["env.fs.read", "env_fs_read", "env.fs.list", "env_fs_list", "env.run", "env_run", "env.fs.write", "env_fs_write"]) {
    expect(platform.declared?.(name)).toBeUndefined();
    expect((await platform.execute(name, { path: "sum.ts" }, ENV)).isError).toBe(true);
  }
  expect(calls).toEqual([]);
  expect((await platform.execute("read_file", { path: "sum.ts" }, ENV)).isError).toBeUndefined();
  expect(calls).toEqual(["env.fs.read"]);
});
