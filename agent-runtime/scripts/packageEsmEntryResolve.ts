import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

/** The parts of a package.json this reads: the `.` export's ESM condition, else `module`, else `main`. */
interface PackageManifest {
  name?: string;
  exports?: unknown;
  module?: string;
  main?: string;
}

/** The `import` target of an `exports` map's `.` entry (a string, or a nested `default`). */
function importExport(exportsField: unknown): string | undefined {
  if (typeof exportsField === "string") return exportsField;
  if (!exportsField || typeof exportsField !== "object") return undefined;
  const map = exportsField as Record<string, unknown>;
  const root = "." in map ? map["."] : map;
  if (typeof root === "string") return root;
  if (!root || typeof root !== "object") return undefined;
  const conditions = root as Record<string, unknown>;
  for (const key of ["import", "node", "default"]) {
    const target = conditions[key];
    if (typeof target === "string") return target;
    if (target && typeof target === "object") {
      const nested = importExport({ ".": target });
      if (nested) return nested;
    }
  }
  return undefined;
}

/** The directory of `pkg`'s own package.json, found from any file `require.resolve` gives for it. */
function packageDir(pkg: string, importer: string): string {
  let dir = dirname(createRequire(importer).resolve(pkg));
  for (;;) {
    const manifest = join(dir, "package.json");
    if (existsSync(manifest) && (JSON.parse(readFileSync(manifest, "utf8")) as PackageManifest).name === pkg) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`no package.json named ${pkg} above ${importer}'s resolution of it`);
    dir = parent;
  }
}

/**
 * The ESM runtime file of the `pkg` install the importer sees: its `exports["."]` `import` target,
 * else its `module` field, else `main`. Never a declaration file: a `.d.ts` target is an error.
 */
export function packageEsmEntry(pkg: string, importer: string): string {
  const dir = packageDir(pkg, importer);
  const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as PackageManifest;
  const target = importExport(manifest.exports) ?? manifest.module ?? manifest.main;
  if (!target) throw new Error(`${pkg} (${dir}) names no runtime entry (exports, module or main)`);
  if (/\.d\.[cm]?ts$/.test(target)) throw new Error(`${pkg}'s runtime entry ${target} is a declaration file`);
  return join(dir, target);
}

/**
 * Bundle each named bare package from its ESM runtime entry (`packageEsmEntry`), resolved from the
 * importer, so whichever node_modules copy it sees is used. Plugin `resolveId` hooks run before
 * rolldown's built-in resolver, which applies tsconfig `paths` FIRST: a package whose path targets a
 * `.d.ts` (for tsc) would otherwise be parsed as code ("Getters and setters must have an
 * implementation" from web-tree-sitter.d.ts). Narrow on purpose: only the listed packages change.
 */
export function packageEsmEntryResolve(name: string, packages: readonly string[]) {
  const names = new Set(packages);
  return {
    name,
    resolveId(source: string, importer: string | undefined): string | null {
      if (!names.has(source) || !importer) {
        return null;
      }
      return packageEsmEntry(source, importer);
    },
  };
}
