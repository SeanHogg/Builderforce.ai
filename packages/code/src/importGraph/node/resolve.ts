/**
 * resolve.ts — where an import specifier leads, by oxc's resolver: the nearest `tsconfig.json` (its `paths` aliases
 * included), package `exports` with the TypeScript conditions, and the `.js` → `.ts` extension alias ESM TypeScript
 * writes. Built-ins are `core`; anything inside `node_modules`, or outside the repository root, is `npm`.
 */

import { isBuiltin } from "node:module";
import * as path from "node:path";
import { ResolverFactory } from "oxc-resolver";
import type { ImportTarget } from "../importGraph.js";

/** Source extensions the graph reads, in resolution order. */
export const IMPORT_GRAPH_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"] as const;

const toPosix = (p: string): string => p.replace(/\\/g, "/");

const isPathLike = (spec: string): boolean => spec.startsWith(".") || spec.startsWith("/") || /^[A-Za-z]:[\\/]/.test(spec);

export type ImportResolver = (fromFile: string, spec: string) => ImportTarget;

/** A resolver for files under `root` (absolute); the `resolved` path it returns is root-relative, `/`-separated. */
export function createImportResolver(root: string): ImportResolver {
  const factory = new ResolverFactory({
    tsconfig: "auto",
    extensions: [...IMPORT_GRAPH_EXTENSIONS, ".json", ".d.ts"],
    extensionAlias: { ".js": [".ts", ".tsx", ".js", ".jsx"], ".mjs": [".mts", ".mjs"], ".cjs": [".cts", ".cjs"] },
    conditionNames: ["types", "import", "require", "node", "default"],
    mainFields: ["types", "module", "main"],
  });
  const rootAbs = path.resolve(root);
  return (fromFile, spec) => {
    if (isBuiltin(spec)) return { kind: "core" };
    const r = factory.resolveFileSync(path.resolve(rootAbs, fromFile), spec);
    if (!r.path) return { kind: isPathLike(spec) ? "unresolved-local" : "unresolved-npm" };
    const rel = toPosix(path.relative(rootAbs, r.path));
    if (rel.startsWith("../") || rel === ".." || path.isAbsolute(rel) || rel.split("/").includes("node_modules")) return { kind: "npm" };
    return { kind: "local", resolved: rel };
  };
}
