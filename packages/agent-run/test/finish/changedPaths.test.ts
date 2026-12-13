/**
 * `state.changedPaths`: every path a run changed (written, edited, DELETED, command-reported) reaches the code-health stop,
 * while `writtenPaths` keeps its own meaning (what the run still delivers).
 */
import { describe, expect, it, vi } from "vitest";
import { createFinishHook } from "../../src/policy/finish/index.js";
import { codeHealthPathsOf, rememberChange } from "../../src/runState.js";
import { policyCtx } from "../support/policyContext.js";

const call = (name: string, args: Record<string, unknown>) => ({ id: "c1", name, args, raw: {}, malformed: false }) as never;
const REPAIR = "Fix the leftover duplicate.";

describe("rememberChange", () => {
  it("records a write and an edit in both sets", () => {
    const ctx = policyCtx();
    rememberChange(ctx.state, call("write_file", { path: "src/a.ts" }), true);
    rememberChange(ctx.state, call("edit_file", { path: "src/b.ts" }), true);
    expect(ctx.state.writtenPaths).toEqual(["src/a.ts", "src/b.ts"]);
    expect(ctx.state.changedPaths).toEqual(["src/a.ts", "src/b.ts"]);
  });

  it("a delete leaves writtenPaths but stays in changedPaths", () => {
    const ctx = policyCtx();
    rememberChange(ctx.state, call("write_file", { path: "src/a.ts" }), true);
    rememberChange(ctx.state, call("delete_file", { path: "src/a.ts" }), true);
    expect(ctx.state.writtenPaths).toEqual([]);
    expect(ctx.state.changedPaths).toEqual(["src/a.ts"]);
  });

  it("a failed call changes nothing", () => {
    const ctx = policyCtx();
    rememberChange(ctx.state, call("delete_file", { path: "src/a.ts" }), false);
    expect(ctx.state.changedPaths ?? []).toEqual([]);
  });

  it("a command reports its changed files in the result, and only a command does", () => {
    const ctx = policyCtx();
    rememberChange(ctx.state, call("run_command", { command: "node codemod.js" }), true, { changedFiles: ["src/x.ts", " ", "src/y.ts"] });
    rememberChange(ctx.state, call("read_file", { path: "src/z.ts" }), true, { changedFiles: ["src/z.ts"] });
    expect(ctx.state.changedPaths).toEqual(["src/x.ts", "src/y.ts"]);
    expect(ctx.state.writtenPaths).toEqual([]);
  });
});

describe("codeHealthPathsOf", () => {
  it("is the union of changed and written paths", () => {
    expect(codeHealthPathsOf({ writtenPaths: ["a.ts", "c.ts"], changedPaths: ["a.ts", "b.ts"] })).toEqual(["a.ts", "b.ts", "c.ts"]);
    expect(codeHealthPathsOf({ writtenPaths: ["a.ts"] })).toEqual(["a.ts"]);
  });
});

describe("createFinishHook - changed paths reach code health", () => {
  it("regression: a run that only deletes copies reaches code health", async () => {
    const port = vi.fn(async () => REPAIR);
    const hook = createFinishHook({ codeHealth: port });
    const ctx = policyCtx();
    ctx.task = { ...ctx.task, request: "Remove the duplicate copies of slugify" };
    rememberChange(ctx.state, call("delete_file", { path: "src/slugCopy.ts" }), true);
    expect(ctx.state.writtenPaths).toEqual([]);
    expect(await hook.openWork?.(ctx)).toBe(REPAIR);
    expect(port).toHaveBeenCalledWith(expect.objectContaining({ codeChanged: true, touchedFiles: ["src/slugCopy.ts"] }));
  });

  it("regression: a command-reported change reaches code health", async () => {
    const port = vi.fn(async () => REPAIR);
    const hook = createFinishHook({ codeHealth: port });
    const ctx = policyCtx();
    rememberChange(ctx.state, call("run_command", { command: "node codemod.js" }), true, { changedFiles: ["src/a.ts"] });
    expect(await hook.openWork?.(ctx)).toBe(REPAIR);
    expect(port).toHaveBeenCalledWith(expect.objectContaining({ codeChanged: true, touchedFiles: ["src/a.ts"] }));
  });
});
