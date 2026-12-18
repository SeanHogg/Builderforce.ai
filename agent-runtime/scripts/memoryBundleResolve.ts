import { MEMORY_PACKAGE, memoryBundleAlias } from "./memoryBundleAlias.ts";

/** Every memory specifier: the bare package or one of its subpaths (never `-engine`/`-mcp`). */
const MEMORY_SPECIFIER = /^@seanhogg\/builderforce-memory(?:\/|$)/;

/** The parts of a rolldown log this guard reads (rolldown's `RolldownLog`). */
interface BundleLog {
  code?: string;
  message: string;
  exporter?: string;
  id?: string;
}

/**
 * A MISSING_EXPORT that means a declaration file was bundled in place of runtime code: the
 * exporter is memory or any `.d.ts`. Each one ships as an undefined free variable
 * (`memoryJsonSchema is not defined` at CLI startup), so it is a build failure, never a warning.
 */
export function isDeclarationMissingExport(log: BundleLog): boolean {
  if (log.code !== "MISSING_EXPORT") return false;
  const text = [log.message, log.exporter ?? "", log.id ?? ""].join("\n").replaceAll("\\", "/");
  return text.includes(MEMORY_PACKAGE) || /\.d\.[cm]?ts\b/.test(text);
}

/**
 * Bundle every `@seanhogg/builderforce-memory[/<sub>]` import from the runtime file memory's own
 * `exports` map names (scripts/memoryBundleAlias.ts — the one reading of that map).
 *
 * Why a plugin and not `resolve.alias`: tsconfig.json `paths` map these specifiers onto the
 * `.d.ts` files for tsc, and rolldown's built-in resolver applies those paths ahead of
 * `resolve.alias`, so the bundle inlined declarations and every value import became an undefined
 * free variable. Plugin `resolveId` hooks run BEFORE the built-in resolver (the first non-null
 * result wins, and `order: "pre"` puts this one ahead of tsdown's own plugins), so tsconfig
 * paths are never consulted for memory.
 *
 * An unmapped memory specifier throws instead of falling back to the `.d.ts` path, and the
 * `onLog` hook turns a declaration-file MISSING_EXPORT into a build error.
 */
export function memoryBundleResolve(runtimeFiles: Record<string, string> = memoryBundleAlias()) {
  return {
    name: "builderforce-memory-runtime",
    resolveId: {
      order: "pre" as const,
      filter: { id: MEMORY_SPECIFIER },
      handler(source: string): string | null {
        if (!MEMORY_SPECIFIER.test(source)) return null;
        const file = runtimeFiles[source];
        if (!file) {
          throw new Error(
            `${source} is not an exported runtime entry of ${MEMORY_PACKAGE} (its package.json \`exports\` has no ` +
              `\`import\` file for it); bundling it would inline the tsconfig \`.d.ts\` path and ship undefined values. ` +
              `Known entries: ${Object.keys(runtimeFiles).sort().join(", ")}`,
          );
        }
        return file;
      },
    },
    onLog(_level: string, log: BundleLog): void {
      if (isDeclarationMissingExport(log)) {
        throw new Error(`[${log.code}] a declaration file was bundled as runtime code: ${log.message}`);
      }
    },
  };
}
