import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NO_RUN_HOOKS } from "./runHooks";
import { workspaceRunDirectives } from "./workspaceRunDirectives";

const roots: string[] = [];
function workspace(rules?: string): string {
  const root = mkdtempSync(join(tmpdir(), "bf-directives-"));
  roots.push(root);
  if (rules !== undefined) {
    mkdirSync(join(root, ".builderforce"));
    writeFileSync(join(root, ".builderforce", "rules.md"), rules);
  }
  return root;
}

afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

describe("workspaceRunDirectives", () => {
  it("regression: hands the workspace's committed rules to the run, with no hooks when none are declared", async () => {
    const reported: string[] = [];
    const root = workspace("Always write tests.");
    const directives = await workspaceRunDirectives(root, "run", {
      reportProblems: (at) => { reported.push(at); },
      commandsAllowed: async () => { throw new Error("no hooks: trust is never asked"); },
    });
    expect(directives.rules).toContain("Always write tests.");
    expect(directives.hooks).toBe(NO_RUN_HOOKS);
    // The problem notice is the caller's, asked once per run.
    expect(reported).toEqual([root]);
  });

  it("an empty workspace still gets the standards block and no hooks", async () => {
    const directives = await workspaceRunDirectives(workspace(), "subagent", { reportProblems: () => undefined, commandsAllowed: async () => false });
    expect(directives.hooks).toBe(NO_RUN_HOOKS);
    expect(typeof directives.rules).toBe("string");
  });
});
