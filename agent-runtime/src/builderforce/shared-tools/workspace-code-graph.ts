/**
 * The `code_analysis` tool's facts, read through THE repo map (`@builderforce/code/graph`):
 * the file reference graph (dependencies / dependents / impact radius) comes from its
 * {@link RepoGraph}; the per-file definitions (functions, classes, interfaces, exports) come
 * from the one shared symbol extractor the map itself is built on. This replaced the
 * TypeScript-compiler code map (`ast-parser.ts` + `code-map.ts`).
 */

import fs from "node:fs/promises";
import path from "node:path";
import { nodeWorkspaceFs } from "@builderforce/agent-tools/node-workspace";
import { walkWorkspace } from "@builderforce/agent-tools/workspace";
import { isMapCandidate, RepoGraph, repoMapPort } from "@builderforce/code/graph";
import { extractSymbols, symbolLanguageOf, type CodeSymbol } from "@builderforce/code/parse";
import { matchGlob, isIndexedDirName } from "@builderforce/code/walk";
import { logWarn } from "../../logger.js";

export interface WorkspaceCodeFile {
  /** Absolute path (the platform's separators), as the tool has always reported it. */
  path: string;
  language: string;
  functions: number;
  classes: number;
  interfaces: number;
}

export interface WorkspaceCodeExport {
  name: string;
  kind: string;
  file: string;
}

export interface WorkspaceCodeNode {
  file: string;
  dependencies: number;
  dependents: number;
}

export interface WorkspaceCodeGraph {
  files: WorkspaceCodeFile[];
  exports: WorkspaceCodeExport[];
  /** One node per file, in the order the files were read. */
  nodes: WorkspaceCodeNode[];
  /** Total file-to-file dependency edges. */
  dependencyCount: number;
}

/** Every file under `root` (repo-relative, `/`-separated) matching any of `patterns`. */
export async function matchingFiles(root: string, patterns: readonly string[]): Promise<string[]> {
  const report = (dir: string, error: unknown): void =>
    logWarn(
      `[code_analysis] cannot list ${dir || "."}: ${error instanceof Error ? error.message : String(error)}`,
    );
  try {
    const found = await walkWorkspace(nodeWorkspaceFs(root), {
      start: "",
      unbounded: true,
      dirFilter: (name) => isIndexedDirName(name),
      fileFilter: (rel) => patterns.some((p) => matchGlob(rel, p)),
      onError: report,
    });
    // Depth-first, name order within a directory: the order the files have always been read in.
    const segs = (p: string): string[] => p.split("/");
    return found.paths.sort((a, b) => {
      const x = segs(a);
      const y = segs(b);
      for (let i = 0; i < Math.min(x.length, y.length); i++) {
        if (x[i] !== y[i]) return x[i]! < y[i]! ? -1 : 1;
      }
      return x.length - y.length;
    });
  } catch (error) {
    report("", error); // the root itself cannot be listed: nothing to analyse
    return [];
  }
}

const isTopLevelExport = (s: CodeSymbol): boolean =>
  s.exported && !s.container && s.kind !== "method";

export async function analyzeWorkspaceCode(
  root: string,
  patterns: readonly string[],
): Promise<WorkspaceCodeGraph> {
  const builder = repoMapPort.create();
  const files: WorkspaceCodeFile[] = [];
  const exports: WorkspaceCodeExport[] = [];
  const read: string[] = [];
  for (const rel of await matchingFiles(root, patterns)) {
    const abs = path.join(root, rel);
    try {
      const { size } = await fs.stat(abs);
      if (!repoMapPort.accepts(rel, size)) continue;
      const content = await fs.readFile(abs, "utf-8");
      if (!builder.addFile(rel, content)) continue;
      const symbols = extractSymbols(rel, content);
      const count = (kind: string): number => symbols.filter((s) => s.kind === kind).length;
      files.push({
        path: abs,
        language: symbolLanguageOf(rel) ?? "unknown",
        functions: count("function"),
        classes: count("class"),
        interfaces: count("interface"),
      });
      for (const s of symbols)
        if (isTopLevelExport(s)) exports.push({ name: s.name, kind: s.kind, file: abs });
      read.push(rel);
    } catch {
      // error-logging: unreadable or unparsable file is skipped inside a per-file loop
    }
  }
  const repo = RepoGraph.fromJSON(builder.build());
  const nodes: WorkspaceCodeNode[] = [];
  let dependencyCount = 0;
  for (const rel of read) {
    const i = repo.graph.indexOf(rel);
    if (i === undefined) continue;
    const dependencies = repo.graph.dependencies(i).length;
    dependencyCount += dependencies;
    nodes.push({
      file: path.join(root, rel),
      dependencies,
      dependents: repo.graph.dependents(i).length,
    });
  }
  return { files, exports, nodes, dependencyCount };
}
