import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// The workspace MCP package has no test runner of its own; the extension that hosts it runs its containment tests.
import { workspacePath } from "../../../../packages/agent-tools/src/workspace-mcp/workspaceFiles";

describe("workspace MCP workspacePath containment", () => {
  let base: string;
  let root: string;
  beforeEach(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), "bf-wsmcp-")));
    root = join(base, "b");
    await mkdir(join(root, "src"), { recursive: true });
    await writeFile(join(root, "src", "a.ts"), "x");
  });
  afterEach(() => rm(base, { recursive: true, force: true }));

  it("regression: an existing file inside the root resolves to its real path", async () => {
    expect(await workspacePath(root, "src/a.ts")).toBe(join(root, "src", "a.ts"));
  });

  it("regression: the root itself resolves (a valid list target)", async () => {
    expect(await workspacePath(root, ".")).toBe(root);
  });

  it("regression: a ../ escape and an absolute path are refused", async () => {
    await writeFile(join(base, "outside.ts"), "x");
    expect(await workspacePath(root, "../outside.ts")).toBeNull();
    expect(await workspacePath(root, join(base, "outside.ts"))).toBeNull();
  });

  it("regression: a prefix-sibling (b vs bc) is refused", async () => {
    await mkdir(join(base, "bc"), { recursive: true });
    await writeFile(join(base, "bc", "f.ts"), "x");
    expect(await workspacePath(root, "../bc/f.ts")).toBeNull();
  });

  it("regression: a missing file is refused", async () => {
    expect(await workspacePath(root, "src/missing.ts")).toBeNull();
  });

  it("regression: a link inside the root that points outside it is refused", async () => {
    const outside = join(base, "elsewhere");
    await mkdir(outside, { recursive: true });
    await writeFile(join(outside, "secret.ts"), "x");
    // A junction on Windows (no symlink privilege needed); a plain directory symlink elsewhere.
    await symlink(outside, join(root, "link"), "junction");
    expect(await workspacePath(root, "link/secret.ts")).toBeNull();
  });
});
