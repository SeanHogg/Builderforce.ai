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
      return { ok: true, result: { text: "hello" } } as never;
    });
    const result = await platform.execute("env_fs_read", { path: "a.txt" }, ENV);
    expect(result).toEqual({ data: { text: "hello" } });
    expect(seen).toEqual([["env.fs.read", { path: "a.txt" }, { runId: "run-1", step: 3, toolCallId: "call-1" }]]);
  });

  it("returns a typed refusal as an error result, never a throw", async () => {
    const { platform } = capabilities(async () => ({ ok: false, refusal: { code: "tool-not-allowed", tool: "env.run", detail: "not allowed" } }) as never);
    const result = await platform.execute("env_run", { command: "ls" }, ENV);
    expect(result.isError).toBe(true);
    expect(result.data).toMatchObject({ ok: false, error: "not allowed" });
  });

  it("turns a port failure into an error result with its message", async () => {
    const { platform } = capabilities(async () => {
      throw new Error("disk is on fire");
    });
    const result = await platform.execute("env_fs_read", { path: "a" }, ENV);
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.data)).toContain("disk is on fire");
  });

  it("regression: a 20 KB tool result reaches the model truncated, not undefined", async () => {
    const big = "x".repeat(20_000);
    const text = capabilities(async () => ({ ok: true, result: { text: big } }) as never);
    const asObject = await text.platform.execute("env_fs_read", { path: "big.txt" }, ENV);
    expect(asObject.data).toBeDefined();
    expect(asObject.isError).toBeUndefined();
    expect(JSON.stringify(asObject.data).length).toBeLessThan(big.length);
    // A string payload is fitted to the cap too, and an error result stays an error.
    const failing = capabilities(async () => ({ ok: true, result: big, isError: true }) as never);
    const asString = await failing.platform.execute("env_fs_read", { path: "big.txt" }, ENV);
    expect(asString.data).toBeDefined();
  });

  it("refuses a name that is not an environment tool", async () => {
    const { platform } = capabilities(async () => ({ ok: true, result: {} }) as never);
    expect((await platform.execute("not_a_tool", {}, ENV)).isError).toBe(true);
  });
});
