/**
 * Generates the workspace the performance gates walk: a handful of source files and, beside them, the dependency / build folders
 * of every ecosystem (the 2026-12-13 crash workspace: ~64,300 files, no git, `node_modules` and other ecosystems' dependency
 * folders). ONE generator for both gates - the deterministic walk budget (a few hundred files, `knowledgeWalk.perfBudget.test.ts`)
 * and the measured VSIX scenario (~40k files, `test-integration/perfWorkspace.ts`) - so they cannot drift apart.
 *
 * It returns what a correct walk must yield (`sources`) and what it must never enter (`skippedDirs`). Files are tiny and written in
 * batches, so generating 40k of them never opens thousands of handles at once.
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";

export interface PerfTreeShape {
  /** Source files under `src/` (spread over folders of {@link SOURCES_PER_FOLDER}). */
  sourceFiles: number;
  /** Files placed in EACH dependency / build folder (spread over sub-folders of {@link DEP_FILES_PER_FOLDER}). */
  depFilesPerFolder: number;
  /** Whether the root is a git work tree (the incident workspace was not). */
  git: boolean;
}

export interface GeneratedPerfTree {
  /** Root-relative `/` paths of every file a correct walk yields. */
  sources: string[];
  /** Root-relative `/` paths of every folder a correct walk never enters (dependency / build / VCS folders). */
  skippedDirs: string[];
  /** Every file written, sources and dependency files together. */
  totalFiles: number;
}

const SOURCES_PER_FOLDER = 20;
const DEP_FILES_PER_FOLDER = 50;
const WRITE_BATCH = 200;

/** A dependency / build folder and the sibling marker files its ecosystem needs for the walk to recognise it (`MARKED_SKIP_DIRS`). */
const DEP_FOLDERS: ReadonlyArray<{ dir: string; markers?: readonly string[] }> = [
  { dir: "node_modules" },
  { dir: "web/node_modules", markers: ["web/package.json"] },
  { dir: "php/vendor", markers: ["php/composer.json"] },
  { dir: "rust/target", markers: ["rust/Cargo.toml"] },
  { dir: "dotnet/bin", markers: ["dotnet/App.csproj"] },
  { dir: "dotnet/obj", markers: ["dotnet/App.csproj"] },
  { dir: "py/.venv" },
  { dir: "py/__pycache__" },
  { dir: "ios/Pods" },
  { dir: "jvm/.gradle" },
  { dir: "dist" },
];

/** Ordinary source files that live beside the dependency folders. */
const EXTRA_SOURCES: readonly string[] = ["web/index.ts", "php/index.php", "rust/main.rs", "dotnet/Program.cs", "py/app.py", "ios/AppDelegate.swift", "jvm/Main.java"];

async function writeAll(root: string, rels: readonly string[]): Promise<void> {
  const folders = new Set(rels.map((rel) => path.dirname(rel)));
  for (const folder of folders) await fs.mkdir(path.join(root, folder), { recursive: true });
  for (let i = 0; i < rels.length; i += WRITE_BATCH) {
    await Promise.all(rels.slice(i, i + WRITE_BATCH).map((rel) => fs.writeFile(path.join(root, rel), "x")));
  }
}

const numbered = (prefix: string, count: number, perFolder: number, ext: string): string[] =>
  Array.from({ length: count }, (_, i) => `${prefix}/g${Math.floor(i / perFolder)}/f${i}.${ext}`);

export async function generatePerfTree(root: string, shape: PerfTreeShape): Promise<GeneratedPerfTree> {
  const sources = new Set<string>(numbered("src", shape.sourceFiles, SOURCES_PER_FOLDER, "ts"));
  for (const extra of EXTRA_SOURCES) sources.add(extra);
  for (const { markers } of DEP_FOLDERS) for (const marker of markers ?? []) sources.add(marker);
  const dependencyFiles = DEP_FOLDERS.flatMap(({ dir }) => numbered(dir, shape.depFilesPerFolder, DEP_FILES_PER_FOLDER, "js"));
  const vcsFiles = shape.git ? [".git/HEAD", ...numbered(".git/objects", Math.min(shape.depFilesPerFolder, 200), DEP_FILES_PER_FOLDER, "obj")] : [];
  await fs.mkdir(root, { recursive: true });
  await writeAll(root, [...sources]);
  await writeAll(root, dependencyFiles);
  await writeAll(root, vcsFiles);
  return {
    sources: [...sources].sort(),
    skippedDirs: [...DEP_FOLDERS.map(({ dir }) => dir), ...(shape.git ? [".git"] : [])],
    totalFiles: sources.size + dependencyFiles.length + vcsFiles.length,
  };
}
