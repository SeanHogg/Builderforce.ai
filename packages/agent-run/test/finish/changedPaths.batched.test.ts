/** A batched `edit_file({ edits: [...] })` names its files per entry: the code-health gate must see every one of them. */
import { describe, expect, it, vi } from "vitest";
import { createFinishHook } from "../../src/policy/finish/index.js";
import { rememberChange } from "../../src/runState.js";
import { policyCtx } from "../support/policyContext.js";

const call = (name: string, args: Record<string, unknown>) => ({ id: "c1", name, args, raw: {}, malformed: false }) as never;

describe("rememberChange - batched edits", () => {
  it("regression: a batched edit_file records every entry's path in both sets", () => {
    const ctx = policyCtx();
    rememberChange(ctx.state, call("edit_file", { edits: [{ path: "src/a.ts", old_string: "x", new_string: "y" }, { path: "src/b.ts", old_string: "p", new_string: "q" }] }), true);
    expect(ctx.state.changedPaths).toEqual(["src/a.ts", "src/b.ts"]);
    expect(ctx.state.writtenPaths).toEqual(["src/a.ts", "src/b.ts"]);
  });

  it("regression: a batched edit reaches code health as touched files", async () => {
    const port = vi.fn(async () => "Fix it.");
    const hook = createFinishHook({ codeHealth: port });
    const ctx = policyCtx();
    rememberChange(ctx.state, call("edit_file", { edits: [{ path: "src/a.ts", old_string: "x", new_string: "y" }, { path: "src/b.ts", content: "z" }] }), true);
    await hook.openWork?.(ctx);
    expect(port).toHaveBeenCalledWith(expect.objectContaining({ codeChanged: true, touchedFiles: ["src/a.ts", "src/b.ts"] }));
  });

  it("a failed batched edit changes nothing", () => {
    const ctx = policyCtx();
    rememberChange(ctx.state, call("edit_file", { edits: [{ path: "src/a.ts", old_string: "x", new_string: "y" }] }), false);
    expect(ctx.state.changedPaths ?? []).toEqual([]);
    expect(ctx.state.writtenPaths).toEqual([]);
  });

  it("a delegation that reports its children's files is still read from the result", () => {
    const ctx = policyCtx();
    rememberChange(ctx.state, call("spawn_agent", { task: "rename" }), true, { changedFiles: ["src/c.ts"] });
    expect(ctx.state.changedPaths).toEqual(["src/c.ts"]);
  });
});
