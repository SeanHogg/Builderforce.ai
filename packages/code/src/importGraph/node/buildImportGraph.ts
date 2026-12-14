/**
 * buildImportGraph.ts — the import graph of one directory of a repository, on disk: walk the source files, read each
 * one's imports with oxc, resolve them with oxc, and hand the result to the pure report (`../importGraph.ts`).
 *
 * The walk skips the ONE workspace skip list (`walk/skipDirs.ts`), every dot-directory, declaration files, and any
 * root-relative path the configuration's `options.exclude.path` regex matches (the folders git ignores, from the host).
 */

import { readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { isMarkedSkipDir, WORKSPACE_SKIP_DIRS } from "../../walk/skipDirs.js";
import { buildImportGraphReport, type ImportGraphConfig, type ImportGraphReport, type SourceFileImports } from "../importGraph.js";
import { extractImports } from "./extract.js";
import { createImportResolver, IMPORT_GRAPH_EXTENSIONS } from "./resolve.js";

const SOURCE = new Set<string>(IMPORT_GRAPH_EXTENSIONS);
const isDeclaration = (name: string): boolean => /\.d\.[cm]?ts$/.test(name);
const toPosix = (p: string): string => p.replace(/\\/g, "/");

/** The source files under `scope` (root-relative, `/`-separated, sorted). */
export function listSourceFiles(root: string, scope: string, exclude?: RegExp): string[] {
  const out: string[] = [];
  const start = path.resolve(root, scope);
  const stack = [start];
  while (stack.length > 0) {
    const dir = stack.pop()!;
    const entries = readdirSync(dir, { withFileTypes: true });
    // A marker-conditioned dependency folder (`bin`/`obj` beside a `.csproj`, `vendor` beside `composer.json`, …) is the ONE skip
    // list's too: without this the graph read and parsed every file of a .NET build output.
    const siblings = entries.map((entry) => entry.name);
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      const rel = toPosix(path.relative(root, abs));
      if (exclude?.test(rel)) continue;
      if (entry.isDirectory()) {
        if (entry.name.startsWith(".") || WORKSPACE_SKIP_DIRS.has(entry.name.toLowerCase()) || isMarkedSkipDir(entry.name, siblings)) continue;
        stack.push(abs);
      } else if (entry.isFile() && SOURCE.has(path.extname(entry.name)) && !isDeclaration(entry.name)) {
        out.push(rel);
      }
    }
  }
  return out.sort();
}

export interface ImportGraphRun {
  report: ImportGraphReport;
  /** Files oxc reported syntax errors in (their imports up to the error were still read). */
  parseErrors: string[];
}

/** The graph of `scope` (relative to `root`) under `config`. */
export function buildImportGraph(root: string, scope: string, config: ImportGraphConfig = {}): ImportGraphRun {
  const excludeSource = config.options?.exclude?.path;
  const files = listSourceFiles(root, scope, excludeSource ? new RegExp(excludeSource) : undefined);
  const resolve = createImportResolver(root);
  const parseErrors: string[] = [];
  const sources: SourceFileImports[] = files.map((source) => {
    const code = readFileSync(path.join(root, source), "utf8");
    const extracted = extractImports(source, code);
    if (extracted.parseErrors > 0) parseErrors.push(source);
    return { source, imports: extracted.imports.map((ref) => ({ ...ref, ...resolve(source, ref.module) })) };
  });
  return { report: buildImportGraphReport(sources, config.forbidden ?? []), parseErrors };
}
