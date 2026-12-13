/**
 * PERF BUDGET (deterministic): the knowledge walk's WORK, counted, never timed. Budgets come from `perf-baseline.json`.
 * 2026-12-13: a plan walked ~64,300 files of a non-git workspace (node_modules + other ecosystems' dependency folders), took 8.4 s,
 * pushed the host heap to ~1.9 GB and crashed VS Code (0xE0000008) three times. The real `createFsDirectorySource` + `walkKnowledgeTree`
 * run here over a real temp tree; a wrapper counts every directory read, stat and file read the walk makes.
 */

import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFsDirectorySource, MAX_LISTED_FILES, type KnowledgeFs } from "@builderforce/agent-tools/knowledge";
import { perfBaselineForTests } from "../diagnostics/perfBaseline.test-util";
import { generatePerfTree, type GeneratedPerfTree } from "../diagnostics/perfWorkspaceTree";

const SOURCE_FILES = 200;
const DEP_FILES_PER_FOLDER = 300;
const budgets = perfBaselineForTests().budgets;

const slash = (p: string): string => p.replace(/\\/g, "/");

/** A real-disk KnowledgeFs that records every path the walk touches. */
function countingFs(): { fs: KnowledgeFs; touched: string[]; readDirectories: number; stats: number } {
  const state = { touched: [] as string[], readDirectories: 0, stats: 0 };
  const real: KnowledgeFs = {
    async readDirectory(p) {
      state.touched.push(p);
      state.readDirectories += 1;
      return (await fs.readdir(p, { withFileTypes: true })).filter((e) => e.isDirectory() || e.isFile()).map((e) => [e.name, e.isDirectory() ? "dir" : "file"] as [string, "file" | "dir"]);
    },
    async stat(p) {
      state.touched.push(p);
      state.stats += 1;
      const s = await fs.stat(p);
      return { mtime: s.mtimeMs, size: s.size };
    },
    async readFile(p) {
      state.touched.push(p);
      return new Uint8Array(await fs.readFile(p));
    },
  };
  return { fs: real, touched: state.touched, get readDirectories() { return state.readDirectories; }, get stats() { return state.stats; } };
}

interface Walked { yielded: string[]; touched: string[]; readDirectories: number; stats: number; incomplete: boolean }

async function walk(root: string, options: { maxListed?: number } = {}): Promise<Walked> {
  const counting = countingFs();
  const source = createFsDirectorySource({ fs: counting.fs, rootPath: slash(root), rootId: "perf", title: "perf", ...options });
  const yielded: string[] = [];
  for await (const file of source.list()) yielded.push(file.path);
  return { yielded, touched: counting.touched, readDirectories: counting.readDirectories, stats: counting.stats, incomplete: source.listingReport?.().incomplete ?? false };
}

const insideAny = (touched: string, root: string, dirs: readonly string[]): boolean =>
  dirs.some((dir) => touched === `${slash(root)}/${dir}` || touched.startsWith(`${slash(root)}/${dir}/`));

/** The folders a correct walk reads: the root and every ancestor folder of a source file. */
function expectedDirectoryReads(sources: readonly string[]): number {
  const dirs = new Set<string>([""]);
  for (const source of sources) {
    const parts = source.split("/").slice(0, -1);
    for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
  }
  return dirs.size;
}

const trees: Array<{ label: string; git: boolean; root: string; tree?: GeneratedPerfTree }> = [
  { label: "a NON-git workspace (the incident's)", git: false, root: "" },
  { label: "a git work tree", git: true, root: "" },
];

beforeAll(async () => {
  for (const entry of trees) {
    entry.root = await fs.mkdtemp(path.join(os.tmpdir(), `bf-perf-walk-${entry.git ? "git" : "nogit"}-`));
    entry.tree = await generatePerfTree(entry.root, { sourceFiles: SOURCE_FILES, depFilesPerFolder: DEP_FILES_PER_FOLDER, git: entry.git });
  }
}, 60_000);

afterAll(async () => {
  await Promise.all(trees.map((entry) => entry.root && fs.rm(entry.root, { recursive: true, force: true })));
});

describe.each(trees)("regression: the knowledge walk over $label never reads a dependency folder", (entry) => {
  it("yields exactly the source files: zero extra files visited", async () => {
    const tree = entry.tree!;
    expect(tree.totalFiles).toBeGreaterThan(tree.sources.length * 10);
    const { yielded } = await walk(entry.root);
    expect([...yielded].sort()).toEqual(tree.sources);
    expect(yielded.length - tree.sources.length).toBeLessThanOrEqual(budgets.walkExtraFilesVisited.max);
  });

  it("makes zero reads, stats or directory listings inside any skipped dependency / build / VCS folder", async () => {
    const tree = entry.tree!;
    const { touched } = await walk(entry.root);
    const inside = touched.filter((p) => insideAny(p, entry.root, tree.skippedDirs));
    expect(inside.slice(0, 5)).toEqual([]);
    expect(inside.length).toBeLessThanOrEqual(budgets.walkDependencyReads.max);
  });

  it("lists each source folder once: directory reads equal the folders that hold sources", async () => {
    const { readDirectories } = await walk(entry.root);
    expect(readDirectories).toBeLessThanOrEqual(expectedDirectoryReads(entry.tree!.sources));
  });
});

describe("regression: a plan's listing is capped, never the whole tree", () => {
  it("MAX_LISTED_FILES stays within the baseline cap", () => {
    expect(MAX_LISTED_FILES).toBeLessThanOrEqual(budgets.planMaxListedFiles.max);
  });

  it("a walk with maxListed stops at the cap, reports itself incomplete and stats no more files than it listed", async () => {
    const entry = trees[0]!;
    const cap = 40;
    const { yielded, stats, incomplete } = await walk(entry.root, { maxListed: cap });
    expect(yielded).toHaveLength(cap);
    expect(incomplete).toBe(true);
    // Hashing never starts past the cap: stats are bounded by the cap, not by the ~200 sources.
    expect(stats).toBeLessThanOrEqual(cap);
  });
});
