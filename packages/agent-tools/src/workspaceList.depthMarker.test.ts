import { describe, expect, it } from "vitest";
import { memoryWorkspaceFs } from "./memoryWorkspaceFs.js";
import { walkWorkspace } from "./workspaceList.js";

const all = (): boolean => true;

describe("walkWorkspace maxDepth repo marker", () => {
  it("regression: a directory at the depth limit reports its immediate .git, and no other child beyond it", async () => {
    const fs = memoryWorkspaceFs({
      "w/four.ts": "",
      "w/.git/HEAD": "",
      "w/src/deep.ts": "",
      "x/y/two.ts": "",
      "x/y/.git/HEAD": "",
    });
    const r = await walkWorkspace(fs, { start: "", dirFilter: all, maxDepth: 1 });
    expect(r.dirs).toEqual(expect.arrayContaining(["w", "x", "w/.git"]));
    expect(r.dirs).not.toContain("w/src");
    expect(r.dirs).not.toContain("x/y");
    expect(r.dirs).not.toContain("x/y/.git");
    expect(r.paths).not.toContain("w/.git/HEAD");
    expect(r.paths).not.toContain("w/src/deep.ts");
  });
});
