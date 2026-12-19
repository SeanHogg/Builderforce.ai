/**
 * The workspace's standards ride the opening (gated on code, `assembleOpening`), never the rules: a run reads them once, and a
 * chat-only run reads none. `.builderforce/standards.md` surfaces as `standardsOverride`.
 */
import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { STANDARDS_SECTION_HEADING } from "@builderforce/agent-tools";
import { workspaceRunDirectives } from "./workspaceRunDirectives";

const roots: string[] = [];
function workspace(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "bf-standards-"));
  roots.push(root);
  mkdirSync(join(root, ".builderforce"));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(root, ".builderforce", name), body);
  return root;
}
const ports = { reportProblems: () => undefined, commandsAllowed: async () => false };

afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

describe("workspaceRunDirectives standards", () => {
  it("regression: the rules carry no standards block", async () => {
    const directives = await workspaceRunDirectives(workspace({ "rules.md": "Always write tests." }), "run", ports);
    expect(directives.rules).toContain("Always write tests.");
    expect(directives.rules).not.toContain(STANDARDS_SECTION_HEADING);
    expect(directives.rules).not.toContain("Engineering standards");
    expect(directives).not.toHaveProperty("standardsOverride");
  });

  it("regression: the workspace's .builderforce/standards.md is handed on as standardsOverride, not folded into the rules", async () => {
    const directives = await workspaceRunDirectives(workspace({ "standards.md": "Use the house style." }), "subagent", ports);
    expect(directives.standardsOverride).toBe("Use the house style.");
    expect(directives.rules).not.toContain("Use the house style.");
  });
});
