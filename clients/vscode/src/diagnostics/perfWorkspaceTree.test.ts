import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generatePerfTree } from "./perfWorkspaceTree";

const made: string[] = [];
afterEach(async () => { await Promise.all(made.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true }))); });

async function listFiles(root: string, rel = ""): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await fs.readdir(path.join(root, rel), { withFileTypes: true })) {
    const child = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...await listFiles(root, child));
    else out.push(child);
  }
  return out;
}

describe("generatePerfTree", () => {
  it("writes exactly totalFiles files, sources outside every skipped dir and the rest inside one", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-perf-tree-"));
    made.push(root);
    const tree = await generatePerfTree(root, { sourceFiles: 45, depFilesPerFolder: 120, git: false });
    const written = await listFiles(root);
    expect(written).toHaveLength(tree.totalFiles);
    const underSkipped = (rel: string): boolean => tree.skippedDirs.some((dir) => rel.startsWith(`${dir}/`));
    expect(written.filter((rel) => !underSkipped(rel)).sort()).toEqual(tree.sources);
    expect(tree.skippedDirs).toContain("node_modules");
    expect(tree.skippedDirs).not.toContain(".git");
  });

  it("adds a .git store only when asked", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-perf-tree-"));
    made.push(root);
    const tree = await generatePerfTree(root, { sourceFiles: 5, depFilesPerFolder: 10, git: true });
    expect(tree.skippedDirs).toContain(".git");
    expect((await fs.stat(path.join(root, ".git", "HEAD"))).isFile()).toBe(true);
  });
});
