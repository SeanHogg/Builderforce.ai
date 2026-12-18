import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const MEMORY_PACKAGE = "@seanhogg/builderforce-memory";

type ExportEntry = string | { types?: string; import?: string };

/**
 * The directory of this package's own install of memory (null when absent). The source-only
 * packages compiled here install nothing, so every memory subpath they import resolves from here.
 */
export function memoryInstallDir(from: string = import.meta.dirname): string | null {
  // Node's own lookup (each ancestor's node_modules), done by hand: memory's `exports` map lists
  // neither `./package.json` nor a `require` condition, so require.resolve throws
  // ERR_PACKAGE_PATH_NOT_EXPORTED for it even when it is installed.
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", MEMORY_PACKAGE);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (dir === dirname(dir)) return null;
  }
}

/**
 * The bundler's view of memory: each exported specifier (the bare package for `.`, else
 * `<package>/<subpath>`) -> the runtime file its `exports` map names for `import`. tsconfig
 * `paths` map the same subpaths onto the `.d.ts` files (so tsc sees types); a bundler that
 * followed those would inline a declaration with no values (`/tokens` declares CHARS_PER_TOKEN
 * only in its index.d.ts). The `exports` map is the single source of the layout; the paths test
 * holds tsconfig to it, and scripts/memoryBundleResolve.ts resolves every memory import from it.
 */
export function memoryBundleAlias(installDir: string | null = memoryInstallDir()): Record<string, string> {
  // No install means the bundle would silently fall back to the `.d.ts` paths and ship without
  // memory's values (the `CHARS_PER_TOKEN is not defined` crash), so the build stops here instead.
  if (!installDir) throw new Error(`${MEMORY_PACKAGE} is not installed in agent-runtime; run the install before bundling`);
  const manifest = JSON.parse(readFileSync(join(installDir, "package.json"), "utf8")) as {
    exports?: Record<string, ExportEntry>;
  };
  const alias: Record<string, string> = {};
  for (const [key, entry] of Object.entries(manifest.exports ?? {})) {
    if (typeof entry === "string" || !entry.import) continue;
    const file = join(installDir, entry.import);
    if (existsSync(file)) alias[key === "." ? MEMORY_PACKAGE : `${MEMORY_PACKAGE}/${key.slice(2)}`] = file;
  }
  return alias;
}
