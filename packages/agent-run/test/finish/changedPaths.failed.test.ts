/**
 * A FAILED delegation or command may already have written files; what it reports still reaches the code-health gate.
 */
import { describe, expect, it } from "vitest";
import { codeHealthPathsOf, rememberChange } from "../../src/runState.js";
import { policyCtx } from "../support/policyContext.js";

const call = (name: string, args: Record<string, unknown>) => ({ id: "c1", name, args, raw: {}, malformed: false }) as never;

describe("rememberChange - failed calls", () => {
  it("regression: a failed wait_agents that reports changedFiles still lands in codeHealthPathsOf", () => {
    const ctx = policyCtx();
    rememberChange(ctx.state, call("wait_agents", {}), false, { changedFiles: ["src/child.ts"] });
    expect(codeHealthPathsOf(ctx.state)).toEqual(["src/child.ts"]);
  });

  it("regression: a failed run_command that reports changedFiles still lands in codeHealthPathsOf", () => {
    const ctx = policyCtx();
    rememberChange(ctx.state, call("run_command", { command: "node codemod.js" }), false, { changedFiles: ["src/x.ts"] });
    expect(codeHealthPathsOf(ctx.state)).toEqual(["src/x.ts"]);
  });

  it("a failed direct write still changes nothing", () => {
    const ctx = policyCtx();
    rememberChange(ctx.state, call("write_file", { path: "src/a.ts" }), false, { changedFiles: ["src/a.ts"] });
    expect(codeHealthPathsOf(ctx.state)).toEqual([]);
  });
});
