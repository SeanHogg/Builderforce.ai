import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { materializeBeforeTree } from "./beforeTree";

describe("materializeBeforeTree: which node_modules links are rebuilt inside the tree", () => {
  it("regression: a workspace package under the repository root is relinked into the tree; the root's prefix-sibling stays the installed copy", async () => {
    const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "bf-treecontain-")));
    const root = path.join(base, "repo");
    const sibling = path.join(base, "repoc"); // `repo` is a string prefix of `repoc`, but not a parent of it
    try {
      fs.mkdirSync(path.join(root, "pkg"), { recursive: true });
      fs.mkdirSync(path.join(root, "node_modules"), { recursive: true });
      fs.mkdirSync(sibling, { recursive: true });
      execFileSync("git", ["init", "-q"], { cwd: root });
      fs.writeFileSync(path.join(root, ".gitignore"), "node_modules/\n");
      fs.writeFileSync(path.join(root, "package.json"), "{}");
      fs.writeFileSync(path.join(root, "pkg", "index.js"), "inside\n");
      fs.writeFileSync(path.join(sibling, "index.js"), "outside\n");
      // Junctions on Windows (no symlink privilege needed); plain directory symlinks elsewhere.
      fs.symlinkSync(path.join(root, "pkg"), path.join(root, "node_modules", "ws"), "junction");
      fs.symlinkSync(sibling, path.join(root, "node_modules", "ext"), "junction");

      const tree = await materializeBeforeTree(root, [], undefined, "copy");
      expect(tree).toBeDefined();
      const dir = fs.realpathSync(tree!.dir);
      try {
        // Inside the root: the tree's OWN copy of the package, never the working tree's.
        expect(fs.realpathSync(path.join(dir, "node_modules", "ws"))).toBe(fs.realpathSync(path.join(dir, "pkg")));
        // Outside the root (a prefix-sibling): the installed copy, untouched.
        expect(fs.realpathSync(path.join(dir, "node_modules", "ext"))).toBe(sibling);
      } finally {
        await tree!.dispose();
      }
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});
