import { describe, expect, it } from "vitest";
import { memoryWorkspaceFs } from "./memoryWorkspaceFs.js";
import type { WorkspaceFs } from "./workspace.js";
import { walkWorkspace } from "./workspaceList.js";

const tree = (): WorkspaceFs =>
  memoryWorkspaceFs({
    "a.ts": "",
    "b.md": "",
    "x/one.ts": "",
    "x/y/two.ts": "",
    "x/y/z/three.ts": "",
    "w/four.ts": "",
    "w/.git/HEAD": "",
  });

const all = (): boolean => true;

describe("walkWorkspace options", () => {
  it("maxFiles caps the walk and says so", async () => {
    const r = await walkWorkspace(tree(), { start: "", dirFilter: all, maxFiles: 2 });
    expect(r.paths).toHaveLength(2);
    expect(r.truncated).toBe(true);
  });

  it("fileFilter keeps only the files it accepts", async () => {
    const r = await walkWorkspace(tree(), { start: "", dirFilter: all, fileFilter: (p) => p.endsWith(".md") });
    expect(r.paths).toEqual(["b.md"]);
  });

  it("maxDepth stops the descent: a deeper directory is neither listed nor entered", async () => {
    const r = await walkWorkspace(tree(), { start: "", dirFilter: all, maxDepth: 1 });
    expect(r.paths).toEqual(["a.ts", "b.md", "w/four.ts", "x/one.ts"]);
    expect(r.dirs).toEqual(expect.arrayContaining(["x", "w", "w/.git"]));
    expect(r.dirs).not.toContain("x/y");
  });

  it("maxDirs lists at most that many directories and reports truncation", async () => {
    const r = await walkWorkspace(tree(), { start: "", dirFilter: all, maxDirs: 2 });
    expect(r.truncated).toBe(true);
    expect(r.paths).not.toContain("x/y/z/three.ts");
  });

  it("filterEntries can drop a whole directory (a nested checkout)", async () => {
    const r = await walkWorkspace(tree(), {
      start: "",
      dirFilter: all,
      filterEntries: (dir, entries) => (dir !== "" && entries.some((e) => e.path.endsWith("/.git")) ? [] : entries),
    });
    expect(r.paths).not.toContain("w/four.ts");
    expect(r.paths).toContain("x/one.ts");
  });

  it("dirFilter receives the directory path as well as its name", async () => {
    const seen: string[] = [];
    await walkWorkspace(tree(), { start: "", dirFilter: (_n, p) => { seen.push(p); return p !== "x/y"; } });
    expect(seen).toContain("x/y");
    expect(seen).not.toContain("x/y/z");
  });

  it("onError reports a nested directory that cannot be listed; the start still throws", async () => {
    const base = tree();
    const failing: WorkspaceFs = {
      ...base,
      list(dir, o) {
        if (dir === "x") throw new Error("denied");
        return base.list(dir, o);
      },
    };
    const errors: string[] = [];
    const r = await walkWorkspace(failing, { start: "", dirFilter: all, onError: (d) => errors.push(d) });
    expect(errors).toEqual(["x"]);
    expect(r.paths).toContain("a.ts");
    await expect(walkWorkspace(failing, { start: "x", dirFilter: all })).rejects.toThrow("denied");
  });
});
